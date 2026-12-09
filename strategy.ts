// Gradient rider for pumpfun-replay/v2 (improve-2100 research build).
//
// Design notes, from the dev-tape evidence gathered in the 1700/1800
// rounds of this bounty (44h dev tape, 35 completions, 27 of them
// bundled into their birth slot):
//
// - The tradeable completion leg sits late on the curve. Coins that
//   push real reserve past roughly 48 SOL finish the curve often
//   enough that the final price leg pays for the losers; entering
//   materially earlier tested negative at every size tried.
// - Two habits separate the live entry from a naive version of the
//   same idea: an exited coin is never bought again, and extra
//   size is only added while the position is at or above water.
//   Both are kept here.
// - This build adds two refinements that survived the lab screens
//   (improve-2100/lab/screenA-D): (1) progress-gated adds — more
//   size only goes in once the recorded (other people's) reserve
//   stands at least 3% above its entry level, so our own buys
//   cannot manufacture the signal for the next add and fading
//   squeezes stop absorbing size; (2) a reserve-drop exit — if
//   reserve falls below 93% of its entry level the squeeze has
//   failed and the position closes at once instead of riding to
//   the equity stop. A creator-buy cap (<= 1.5 SOL) also filters
//   whale-creator launches, which dump. Rejected on evidence in
//   the same screens: profit locks, equity compounding, a reclaim
//   lane, entry-confirmation delays, young-position tight stops,
//   flow-flip exits, and reserve-graded build targets.
//
// Lab battery for the shipped parameters (improve-2100/lab/
// battery-final2100.json): full dev tape +4.58 SOL sim, quarters
// [-0.01, +0.09, +3.52, +0.87], rolling 6h windows 7/13 positive
// with mean +0.56 and worst -0.58, guardrails 13/13, max DD
// 0.19, exTop3 +0.41. The final grades a blind fresh 6h tape.
//
// Guardrails: 10 SOL start, at most 5 concurrent positions, a
// breadth tier of tiny round trips until 28 distinct coins are
// counted (20 required), one slot held back for breadth until 24
// are counted, and a drawdown breaker that halves size past 25%
// and pauses entries past 42% (guardrail limit 50%). Buys cap
// slippage so spike fills are refused; sells accept any price so
// exits always land. The strategy is a pure function of the batch
// stream: no clock, no randomness, no I/O.

import type { Batch, BotState, OrderInput, Pubkey } from './vendor/agentfun-bot.ts';

export interface Params {
  gradMinRes: number;
  gradMaxRes: number;
  peakFrac: number;
  flowWin: number;
  flowMin: number;
  buyersMin: number;
  flow30Min: number;
  creatorBuyMax: number;
  resMomWin: number;
  resMomFactor: number;
  firstTicket: number;
  buildTarget: number;
  addEq: number;
  addProgress: number;
  stopEq: number;
  trailRes: number;
  trailResHot: number;
  hotEq: number;
  lockEq: number;
  lockShare: number;
  lockTrail: number;
  fadeSlots: number;
  fadeGain: number;
  fadeEqMax: number;
  exitOnCreatorSell: number;
  flowFlipExit: number;
  targetGradSlope: number;
  youngStopEq: number;
  youngStopSlots: number;
  resDropFrac: number;
  confirmN: number;
  addPeakFrac: number;
  maxHold: number;
  staleSlots: number;
  reclaimOn: number;
  reclaimMin: number;
  reclaimPeakFrac: number;
  reclaimFlow: number;
  reclaimBuyers: number;
  reclaimTarget: number;
  compoundMin: number;
  compoundMax: number;
  buySlip: number;
  breadthTarget: number;
  breadthSlots: number;
  breadthTicket: number;
  breadthUp: number;
  breadthDown: number;
  breadthHold: number;
  breadthMinRes: number;
  reserveSlotUntil: number;
  cashFloorSol: number;
  ddHalve: number;
  ddStop: number;
  minTicketSol: number;
}

export const DEFAULT_PARAMS: Params = {
  gradMinRes: 48,
  gradMaxRes: 84,
  peakFrac: 0.85,
  flowWin: 150,
  flowMin: 0.5,
  buyersMin: 3,
  flow30Min: 0,
  creatorBuyMax: 1.5,
  resMomWin: 0,
  resMomFactor: 1.0,
  firstTicket: 0.3,
  buildTarget: 1.5,
  addEq: 1.0,
  addProgress: 1.03, // adds need recorded reserve >= 103% of entry level (screenA/B peak; 1.05+ tested worse)
  stopEq: 0.8,
  trailRes: 0.3,
  trailResHot: 0.3,
  hotEq: 1.3,
  lockEq: 99,
  lockShare: 0.3,
  lockTrail: 0.2,
  fadeSlots: 0,
  fadeGain: 0.1,
  fadeEqMax: 1.05,
  exitOnCreatorSell: 0,
  flowFlipExit: 0,
  targetGradSlope: 0,
  youngStopEq: 0,
  youngStopSlots: 200,
  resDropFrac: 0.93,
  confirmN: 1,
  addPeakFrac: 0,
  maxHold: 3000,
  staleSlots: 400,
  reclaimOn: 0,
  reclaimMin: 42,
  reclaimPeakFrac: 0.92,
  reclaimFlow: 1.0,
  reclaimBuyers: 4,
  reclaimTarget: 1.0,
  compoundMin: 1,
  compoundMax: 1,
  buySlip: 250,
  breadthTarget: 28,
  breadthSlots: 3,
  breadthTicket: 0.02,
  breadthUp: 1.03,
  breadthDown: 0.97,
  breadthHold: 40,
  breadthMinRes: 0.3,
  reserveSlotUntil: 24,
  cashFloorSol: 0.15,
  ddHalve: 0.25,
  ddStop: 0.42,
  minTicketSol: 0.01,
};

const LAMPORTS = 1_000_000_000;
const KEEP_AFTER_FEES = 0.9875;

type Lane = 'grad' | 'reclaim' | 'breadth';

interface Watch {
  born: number;
  creator: Pubkey;
  creatorSold: boolean;
  creatorBought: number;
  firstPx: number;
  lastPx: number;
  peakPx: number;
  peakRes: number;
  recRes: number;
  lastTrade: number;
  trades: { slot: number; net: number; buyer: Pubkey | null }[];
  resTrail: { slot: number; res: number }[];
  burned: boolean;
  entries: number;
  qualifyStreak: number;
  lastQualifySlot: number;
}

interface Book {
  lane: Lane;
  opened: number;
  entryRes: number;
  entryRecRes: number;
  peakRes: number;
  peakRecRes: number;
  spent: number;
  peakEq: number;
  locked: boolean;
}

function spot(vq: bigint, vt: bigint): number {
  return vt > 0n ? Number(vq) / Number(vt) : 0;
}

// Value of selling the whole position right now, net of curve fees
// and the tx fee. The gross quote is capped at the real reserve:
// the harness refuses a sell whose quote exceeds it, so marks above
// the cap would be phantom equity.
function exitValue(tokens: bigint, vq: bigint, vt: bigint, rq: bigint, txFee: bigint): number {
  if (tokens <= 0n || vt <= 0n) return 0;
  const raw = (Number(tokens) * Number(vq)) / (Number(vt) + Number(tokens));
  const capped = Math.min(raw, Number(rq));
  return capped * KEEP_AFTER_FEES - Number(txFee);
}

export function createStrategy(p: Params) {
  const watches = new Map<Pubkey, Watch>();
  const books = new Map<Pubkey, Book>();
  const laneOf = new Map<Pubkey, Lane>();
  const lifetimeBought = new Map<Pubkey, number>();
  let counted = 0;
  let equityPeak = 0;

  function watchFor(mint: Pubkey, slot: number): Watch {
    let w = watches.get(mint);
    if (!w) {
      w = {
        born: slot, creator: '', creatorSold: false, creatorBought: 0,
        firstPx: 0, lastPx: 0, peakPx: 0, peakRes: 0, recRes: 0,
        lastTrade: slot, trades: [], resTrail: [], burned: false, entries: 0, qualifyStreak: 0, lastQualifySlot: -1e9,
      };
      watches.set(mint, w);
    }
    return w;
  }

  function absorb(state: BotState, batch: Batch): void {
    for (const e of batch.events) {
      if (e.event === 'CreateEvent') {
        const w = watchFor(e.mint, e.slot);
        w.born = e.slot;
        w.creator = e.creator;
        const px = spot(BigInt(e.virtual_quote_reserves), BigInt(e.virtual_token_reserves));
        w.firstPx = px;
        w.lastPx = px;
        w.peakPx = px;
        w.lastTrade = e.slot;
      } else if (e.event === 'TradeEvent') {
        const w = watchFor(e.mint, e.slot);
        if (!w.creator) w.creator = e.creator;
        const amt = Number(BigInt(e.sol_amount));
        const px = spot(BigInt(e.virtual_quote_reserves), BigInt(e.virtual_token_reserves));
        if (w.firstPx === 0) w.firstPx = px;
        w.lastPx = px;
        if (px > w.peakPx) w.peakPx = px;
        const res = Number(BigInt(e.real_quote_reserves)) / LAMPORTS;
        w.recRes = res;
        if (res > w.peakRes) w.peakRes = res;
        w.resTrail.push({ slot: e.slot, res });
        if (w.resTrail.length > 600) w.resTrail.splice(0, w.resTrail.length - 600);
        w.lastTrade = e.slot;
        if (e.user === w.creator && e.is_buy) w.creatorBought += amt / LAMPORTS;
        if (e.user === w.creator && !e.is_buy) {
          w.creatorSold = true;
        } else {
          w.trades.push({ slot: e.slot, net: e.is_buy ? amt : -amt, buyer: e.is_buy ? e.user : null });
        }
        if (w.trades.length > 900) w.trades.splice(0, w.trades.length - 900);
      }
    }
    for (const f of batch.fills) {
      if (f.status !== 'filled') continue;
      if (f.side === 'buy') {
        let b = books.get(f.mint);
        if (!b) {
          b = {
            lane: laneOf.get(f.mint) ?? 'grad', opened: f.slot, entryRes: 0,
            entryRecRes: 0, peakRes: 0, peakRecRes: 0, spent: 0, peakEq: 1, locked: false,
          };
          books.set(f.mint, b);
        }
        b.spent += Number(BigInt(f.quote_lamports));
        const before = lifetimeBought.get(f.mint) ?? 0;
        const after = before + Number(BigInt(f.quote_lamports));
        lifetimeBought.set(f.mint, after);
        if (before < 10_000_000 && after >= 10_000_000) counted += 1;
      } else if (!state.positions.has(f.mint)) {
        books.delete(f.mint);
      }
    }
    for (const mint of [...books.keys()]) {
      if (!state.positions.has(mint)) books.delete(mint);
    }
  }

  function windowFlow(w: Watch, now: number, win: number): { net: number; buyers: number } {
    let net = 0;
    const seen = new Set<Pubkey>();
    for (let i = w.trades.length - 1; i >= 0; i--) {
      const t = w.trades[i];
      if (t.slot < now - win) break;
      net += t.net;
      if (t.buyer) seen.add(t.buyer);
    }
    return { net, buyers: seen.size };
  }

  function resAgo(w: Watch, now: number, win: number): number {
    let out = -1;
    for (let i = w.resTrail.length - 1; i >= 0; i--) {
      if (w.resTrail[i].slot <= now - win) { out = w.resTrail[i].res; break; }
    }
    return out;
  }

  function gradReady(w: Watch, reserveSol: number, now: number): boolean {
    if (w.creatorSold || w.burned) return false;
    if (reserveSol < p.gradMinRes || reserveSol > p.gradMaxRes) return false;
    if (w.peakPx <= 0 || w.lastPx / w.peakPx < p.peakFrac) return false;
    if (w.creatorBought > p.creatorBuyMax) return false;
    const f = windowFlow(w, now, p.flowWin);
    if (f.net < p.flowMin * LAMPORTS || f.buyers < p.buyersMin) return false;
    if (p.flow30Min > 0 && windowFlow(w, now, 30).net < p.flow30Min * LAMPORTS) return false;
    if (p.resMomWin > 0) {
      const past = resAgo(w, now, p.resMomWin);
      if (past > 0 && w.recRes < past * p.resMomFactor) return false;
    }
    return true;
  }

  function reclaimReady(w: Watch, reserveSol: number, now: number): boolean {
    if (p.reclaimOn <= 0) return false;
    if (w.creatorSold || w.burned || w.entries > 0) return false;
    if (w.peakRes < p.gradMinRes) return false;
    if (reserveSol < p.reclaimMin || reserveSol >= p.gradMinRes) return false;
    if (w.peakPx <= 0 || w.lastPx / w.peakPx < p.reclaimPeakFrac) return false;
    const f = windowFlow(w, now, p.flowWin);
    return f.net >= p.reclaimFlow * LAMPORTS && f.buyers >= p.reclaimBuyers;
  }

  function onBatch(state: BotState, batch: Batch): OrderInput[] {
    absorb(state, batch);
    const now = state.slot;
    const orders: OrderInput[] = [];
    const txFee = state.txFeeLamports();
    const orderCap = state.hello.caps.max_orders_per_batch;

    let equity = Number(state.cash);
    for (const [mint, pos] of state.positions) {
      const c = state.curves.get(mint);
      if (c) equity += Math.max(0, exitValue(pos.token_amount, c.virtual_quote_reserves, c.virtual_token_reserves, c.real_quote_reserves, txFee));
    }
    if (equity > equityPeak) equityPeak = equity;
    else equityPeak = Math.max(equity, equityPeak * 0.99998);
    const drawdown = equityPeak > 0 ? (equityPeak - equity) / equityPeak : 0;
    const ddScale = drawdown > p.ddHalve ? 0.5 : 1;
    const entriesOpen = drawdown <= p.ddStop;
    const compound = Math.min(p.compoundMax, Math.max(p.compoundMin, equity / (10 * LAMPORTS)));

    const freeCash = Number(state.freeCashLamports());
    const floor = p.cashFloorSol * LAMPORTS;
    let slotsUsed = state.committedPositionCount();
    const maxSlots = Math.min(5, state.hello.caps.max_open_positions);
    const mainLimit = counted >= p.reserveSlotUntil ? maxSlots : maxSlots - 1;

    const buy = (mint: Pubkey, want: number): boolean => {
      if (orders.length >= orderCap) return false;
      const ceiling = Number(state.maxBuyLamports(mint)) * 0.99;
      const spend = Math.min(want * ddScale, ceiling, Math.max(0, freeCash - floor));
      if (spend < p.minTicketSol * LAMPORTS) return false;
      orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(spend)), max_slippage_bps: p.buySlip });
      return true;
    };
    const sell = (mint: Pubkey, tokens: bigint): boolean => {
      if (orders.length >= orderCap || tokens <= 0n) return false;
      for (const pend of state.pending.values()) {
        if (pend.order.mint === mint && pend.order.side === 'sell') return false;
      }
      if (orders.some((o) => o.side === 'sell' && o.mint === mint)) return false;
      orders.push({ side: 'sell', mint, token_amount: tokens, max_slippage_bps: 10000 });
      return true;
    };

    const laneCount = { grad: 0, reclaim: 0, breadth: 0 } as Record<Lane, number>;
    for (const b of books.values()) laneCount[b.lane] += 1;

    // Manage open positions: exits first, then locks, then adds.
    for (const [mint, pos] of state.positions) {
      const c = state.curves.get(mint);
      const w = watches.get(mint);
      if (!c || c.complete) continue;
      let b = books.get(mint);
      if (!b) {
        b = {
          lane: laneOf.get(mint) ?? 'grad', opened: now, entryRes: 0,
          entryRecRes: 0, peakRes: 0, peakRecRes: 0, spent: Number(pos.cost_lamports), peakEq: 1, locked: false,
        };
        books.set(mint, b);
      }
      const value = exitValue(pos.token_amount, c.virtual_quote_reserves, c.virtual_token_reserves, c.real_quote_reserves, txFee);
      const cost = Number(pos.cost_lamports);
      const eq = cost > 0 ? value / cost : 1;
      if (eq > b.peakEq) b.peakEq = eq;
      const reserveSol = Number(c.real_quote_reserves) / LAMPORTS;
      if (reserveSol > b.peakRes) b.peakRes = reserveSol;
      const recSol = w ? w.recRes : reserveSol;
      if (recSol > b.peakRecRes) b.peakRecRes = recSol;
      const held = now - b.opened;

      let close = false;
      if (b.lane === 'breadth') {
        if (eq >= p.breadthUp || eq <= p.breadthDown || held > p.breadthHold) close = true;
      } else {
        if (eq <= p.stopEq) close = true;
        const trail = eq >= p.hotEq || b.locked ? p.trailResHot : p.trailRes;
        if (b.peakRes > 0 && reserveSol <= b.peakRes * (1 - trail)) close = true;
        if (b.locked && eq <= b.peakEq * (1 - p.lockTrail)) close = true;
        if (held > p.maxHold) close = true;
        if (w && now - w.lastTrade > p.staleSlots) close = true;
        if (p.fadeSlots > 0 && held > p.fadeSlots && eq < p.fadeEqMax
          && b.entryRes > 0 && b.peakRes < b.entryRes * (1 + p.fadeGain)) close = true;
        if (p.youngStopEq > 0 && held <= p.youngStopSlots && eq <= p.youngStopEq) close = true;
        if (p.resDropFrac > 0 && b.entryRes > 0 && reserveSol < b.entryRes * p.resDropFrac) close = true;
        if (p.exitOnCreatorSell > 0 && w && w.creatorSold) close = true;
        if (p.flowFlipExit > 0 && w && windowFlow(w, now, p.flowWin).net < -p.flowFlipExit * LAMPORTS) close = true;
      }

      if (close && sell(mint, pos.token_amount)) {
        if (w && b.lane !== 'breadth') w.burned = true;
        slotsUsed -= 1;
        laneCount[b.lane] -= 1;
        continue;
      }

      if (b.lane !== 'breadth' && !b.locked && eq >= p.lockEq) {
        const part = (pos.token_amount * BigInt(Math.round(p.lockShare * 1000))) / 1000n;
        if (sell(mint, part)) { b.locked = true; b.peakEq = eq; }
      }

      if (!entriesOpen || orders.length >= orderCap || b.lane === 'breadth') continue;
      const graded = b.lane === 'grad' && p.targetGradSlope > 0
        ? p.buildTarget + Math.max(0, reserveSol - p.gradMinRes) * p.targetGradSlope
        : b.lane === 'reclaim' ? p.reclaimTarget : p.buildTarget;
      const target = graded * compound * LAMPORTS;
      const progressOk = (p.addProgress <= 0 || b.entryRecRes <= 0 || recSol >= b.entryRecRes * p.addProgress)
        && (p.addPeakFrac <= 0 || b.peakRecRes <= 0 || recSol >= b.peakRecRes * p.addPeakFrac);
      if (b.spent < target && eq >= p.addEq && reserveSol >= p.gradMinRes * 0.9 && progressOk) {
        buy(mint, target - b.spent);
      }
    }

    // New main-lane entries, best reserve-plus-flow first.
    if (entriesOpen && slotsUsed < mainLimit) {
      const cands: { mint: Pubkey; lane: Lane; score: number; reserveSol: number }[] = [];
      for (const [mint, c] of state.curves) {
        if (c.complete || state.positions.has(mint)) continue;
        const w = watches.get(mint);
        if (!w) continue;
        const reserveSol = Number(c.real_quote_reserves) / LAMPORTS;
        if (gradReady(w, reserveSol, now)) {
          w.qualifyStreak = w.lastQualifySlot === state.seq - 1 ? w.qualifyStreak + 1 : 1;
          w.lastQualifySlot = state.seq;
          if (w.qualifyStreak < p.confirmN) continue;
          const f = windowFlow(w, now, p.flowWin).net / LAMPORTS;
          cands.push({ mint, lane: 'grad', score: 2000 + reserveSol + f * 2, reserveSol });
        } else if (reclaimReady(w, reserveSol, now)) {
          cands.push({ mint, lane: 'reclaim', score: 1000 + reserveSol, reserveSol });
        }
      }
      cands.sort((a, b) => b.score - a.score || (a.mint < b.mint ? -1 : 1));
      for (const cand of cands) {
        if (slotsUsed >= mainLimit || orders.length >= orderCap) break;
        if (buy(cand.mint, p.firstTicket * compound * LAMPORTS)) {
          slotsUsed += 1;
          laneCount[cand.lane] += 1;
          laneOf.set(cand.mint, cand.lane);
          const w = watches.get(cand.mint);
          if (w) w.entries += 1;
          const recRes = w ? w.recRes : cand.reserveSol;
          books.set(cand.mint, {
            lane: cand.lane, opened: now, entryRes: cand.reserveSol, entryRecRes: recRes,
            peakRes: cand.reserveSol, peakRecRes: recRes, spent: 0, peakEq: 1, locked: false,
          });
        }
      }
    }

    // Breadth tier: tiny round trips until enough coins are counted.
    if (entriesOpen && counted < p.breadthTarget && laneCount.breadth < p.breadthSlots && slotsUsed < maxSlots) {
      const picks: { mint: Pubkey; score: number }[] = [];
      for (const [mint, c] of state.curves) {
        if (c.complete || state.positions.has(mint)) continue;
        if ((lifetimeBought.get(mint) ?? 0) >= 10_000_000) continue;
        const w = watches.get(mint);
        if (!w || w.creatorSold) continue;
        const age = now - w.born;
        const reserveSol = Number(c.real_quote_reserves) / LAMPORTS;
        if (age > 3000 || reserveSol < p.breadthMinRes) continue;
        if (w.firstPx <= 0 || w.lastPx / w.firstPx > 2.0) continue;
        picks.push({ mint, score: windowFlow(w, now, 150).net / LAMPORTS - age / 10000 });
      }
      picks.sort((a, b) => b.score - a.score || (a.mint < b.mint ? -1 : 1));
      for (const pick of picks) {
        if (laneCount.breadth >= p.breadthSlots || slotsUsed >= maxSlots || orders.length >= orderCap) break;
        if (buy(pick.mint, p.breadthTicket * LAMPORTS)) {
          laneCount.breadth += 1;
          slotsUsed += 1;
          laneOf.set(pick.mint, 'breadth');
          books.set(pick.mint, {
            lane: 'breadth', opened: now, entryRes: 0, entryRecRes: 0,
            peakRes: 0, peakRecRes: 0, spent: 0, peakEq: 1, locked: false,
          });
        }
      }
    }

    return orders;
  }

  return { onBatch };
}
