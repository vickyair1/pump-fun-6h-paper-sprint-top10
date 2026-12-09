// Late-squeeze completion rider with disabled research sleeves
// for pumpfun-replay/v2 (improve-1800 build).
//
// Evidence base (lab/study5.mjs, study6.mjs, study8.mjs,
// study9.mjs; live dev board 18:00 WIB 9 Dec: rank 1 +210.7 SOL,
// rank 3 +33.2, rank 10 +14.9 on the 44h dev tape):
//
// - 27 of 35 dev-tape completions finish in their birth slot
//   (bundled launches) and are untradeable at 2-slot latency. The
//   capturable completion leg belongs to the slow squeezes: coins
//   crossing ~48 SOL reserve complete 60-70% of the time and the
//   completion pays a mechanical ~+50-70% price leg ending in a
//   force-close at curve liquidation value. Reserve 48 is a cliff:
//   entering at 40 tested -7.2 SOL, at 44 +2.4, at 48 +3.4.
// - Launch/burst sleeves were built and rejected on evidence:
//   flow-triggered burst pyramids buy the top of the burst that
//   tripped them (9/169 wins), slot-zero probes and the
//   launch-cohort rider (reserve >= 15 by age 60, creator buy
//   <= 1.5 SOL, >= 4 outside buyers; +10% first-touch EV at
//   recorded prices) still lost in simulation because stop sells
//   gap through barriers on bundle dumps, and every auxiliary
//   sleeve stole position slots from completion legs. They ship
//   disabled (maxConcurrent 0) with their code intact.
// - Self-impact binds size: a 2.0 SOL build target tested -0.1
//   vs +3.4 at 1.5 SOL, and a 60-SOL tier upsized to 1.8 SOL
//   also tested worse; CPPI stake scaling tested worse too
//   (post-win oversizing pays its own exit slippage), so stakes
//   are fixed-scale at the 1.5 SOL target.
//
// Main sleeve (late-squeeze rider): enter reserve >= 48 SOL,
// creator not sold, flow150 >= 0.5 SOL from >= 3 buyers, price
// >= 85% of peak. First ticket 0.3 SOL, builds toward 1.5 SOL
// buying the 1%-of-reserve cap each batch while equity >= 1.0.
// Exits are loose by design — tight trails clip completion legs:
// 0.80 equity stop, 30% reserve trail, 3000-slot time stop,
// 400-slot staleness. An exited coin is never re-entered (the
// done flag: re-entering dead squeezes was the single largest
// bleed found in this build's diagnostics). Liquidation marks
// are capped at the real reserve, matching the harness's sell
// rejection rule, so adds never chase phantom equity.
//
// Guardrails: a breadth tier buys 0.02 SOL tickets on liquid
// young coins until 28 distinct coins hold a >= 0.01 SOL round
// trip; one slot stays reserved for breadth until 24 coins are
// counted. A drawdown breaker on a slowly decaying peak halves
// stakes past 25% drawdown and stops entries past 42%
// (guardrail 50%) without latching shut for the rest of the
// tape. Buy slippage 250bps refuses spike-chasing fills; sells
// at 10000bps so exits always fill. Pure function of the
// batches: no clock, no randomness, no I/O.
//
// Dev battery (lab/battery-final.json): full tape +3.50 SOL
// (official grade-local +3.57), max DD 0.225, quarters
// [-0.01, -0.05, +3.10, +0.67], rolling 6h windows 6/13
// positive with mean +0.46, guardrails 13/13, 2x-fee PnL
// +2.80 official. The final grades a blind fresh 6h tape; the
// entry is a convex completion-capture bot whose fresh-tape
// result depends on the window containing squeezes that
// complete (~5 slow completions per 6h on the dev tape).

import type { Batch, BotState, OrderInput, Pubkey } from './vendor/agentfun-bot.ts';

export interface Params {
  bMaxAgeSlots: number;
  bMinReserveSol: number;
  bMaxReserveSol: number;
  bFlow30Min: number;
  bBuyers30Min: number;
  bRunup150Max: number;
  bProbeSol: number;
  bTargetBaseSol: number;
  bTargetReserveFrac: number;
  bTargetMaxSol: number;
  bAddMinEq: number;
  bStopEq: number;
  bLockEq: number;
  bLockShare: number;
  bTrailGiveBack: number;
  bReserveTrail: number;
  bMaxHoldSlots: number;
  bMaxConcurrent: number;
  bReentryCooldown: number;
  bMaxEntriesPerCoin: number;
  mMinReserveSol: number;
  mMaxReserveSol: number;
  mFlow150Min: number;
  mBuyers150Min: number;
  mFromPeakMin: number;
  mProbeSol: number;
  mTargetBaseSol: number;
  mTargetReserveFrac: number;
  mTargetMaxSol: number;
  mAddMinEq: number;
  mStopEq: number;
  mFaderSlots: number;
  mLockEq: number;
  mLockShare: number;
  mTrailGiveBack: number;
  mReserveTrail: number;
  mMaxHoldSlots: number;
  mMaxConcurrent: number;
  lMinReserveSol: number;
  lFlow150Min: number;
  lBuyers150Min: number;
  lFromPeakMin: number;
  lFirstSol: number;
  lBuildTargetSol: number;
  lTier60TargetSol: number;
  lLockEq: number;
  lLockShare: number;
  lTrailGiveBack: number;
  lAddMinEq: number;
  lStopEq: number;
  lReserveTrail: number;
  lMaxHoldSlots: number;
  stakeScaleMin: number;
  stakeScaleMax: number;
  breadthTarget: number;
  breadthSlots: number;
  breadthTicketSol: number;
  breadthExitUp: number;
  breadthExitDown: number;
  breadthMaxHold: number;
  slotReserveUntilCounted: number;
  cashReserveSol: number;
  ddHalveAt: number;
  ddStopAt: number;
  buySlippageBps: number;
  sellSlippageBps: number;
  minTicketSol: number;
  staleSlots: number;
}

export const DEFAULT_PARAMS: Params = {
  bMaxAgeSlots: 90,
  bMinReserveSol: 12,
  bMaxReserveSol: 70,
  bFlow30Min: 0.2,
  bBuyers30Min: 2,
  bRunup150Max: 1.5,
  bProbeSol: 0.35,
  bTargetBaseSol: 0.4,
  bTargetReserveFrac: 0.04,
  bTargetMaxSol: 2.2,
  bAddMinEq: 1.1,
  bStopEq: 0.7,
  bLockEq: 1.8,
  bLockShare: 0.4,
  bTrailGiveBack: 0.25,
  bReserveTrail: 0.3,
  bMaxHoldSlots: 1500,
  bMaxConcurrent: 0, // cohort sleeve disabled: dev-negative in isolation, stole slots from completion legs (sweepC)
  bReentryCooldown: 200,
  bMaxEntriesPerCoin: 2,
  mMinReserveSol: 30,
  mMaxReserveSol: 50,
  mFlow150Min: 1.0,
  mBuyers150Min: 4,
  mFromPeakMin: 0.9,
  mProbeSol: 0.4,
  mTargetBaseSol: 0.4,
  mTargetReserveFrac: 0.04,
  mTargetMaxSol: 2.2,
  mAddMinEq: 1.0,
  mStopEq: 0.7,
  mFaderSlots: 500,
  mLockEq: 1.6,
  mLockShare: 0.4,
  mTrailGiveBack: 0.3,
  mReserveTrail: 0.3,
  mMaxHoldSlots: 2500,
  mMaxConcurrent: 0, // mid sleeve disabled: dev-negative in isolation (sweepB)
  lMinReserveSol: 48,
  lFlow150Min: 0.5,
  lBuyers150Min: 3,
  lFromPeakMin: 0.85, // 0.85 tested better than 0.9 (sweepE): enters squeezes earlier in their leg
  lFirstSol: 0.3,
  lBuildTargetSol: 1.5,
  lTier60TargetSol: 1.5, // tier-60 upsizing tested worse (sweepD): self-impact ceiling binds
  lLockEq: 99,
  lLockShare: 0.4,
  lTrailGiveBack: 0.25,
  lAddMinEq: 1.0, // adds only at/above water: flattens fresh-window downside (battery-add100)
  lStopEq: 0.8,
  lReserveTrail: 0.3,
  lMaxHoldSlots: 3000,
  stakeScaleMin: 1,
  stakeScaleMax: 1,
  breadthTarget: 28,
  breadthSlots: 3,
  breadthTicketSol: 0.02,
  breadthExitUp: 1.03,
  breadthExitDown: 0.97,
  breadthMaxHold: 40,
  slotReserveUntilCounted: 24,
  cashReserveSol: 0.15,
  ddHalveAt: 0.25,
  ddStopAt: 0.42,
  buySlippageBps: 250,
  sellSlippageBps: 10000,
  minTicketSol: 0.01,
  staleSlots: 200,
};

const SOL = 1_000_000_000;
const FEE_KEEP = 0.9875;

type Sleeve = 'burst' | 'mid' | 'late' | 'breadth';

interface Tape {
  born: number;
  creator: Pubkey;
  devSold: boolean;
  firstPrice: number;
  lastPrice: number;
  peakPrice: number;
  peakReserveSol: number;
  lastTradeSlot: number;
  flow: { slot: number; net: number; buyer: Pubkey | null }[];
  creatorBuySol: number;
  recordedReserveSol: number;
  cohortSlot: number;
  done: boolean;
  exitRecordedSol: number;
  outsideBuyers: Set<Pubkey>;
  entries: number;
  lastExitSlot: number;
}

interface Ticket {
  sleeve: Sleeve;
  openedSlot: number;
  entryReserveSol: number;
  entryRecordedSol: number;
  peakRecordedSol: number;
  peakReserveSol: number;
  spent: number;
  peakEquity: number;
  locked: boolean;
  lockStage: number;
}

function priceOf(vq: bigint, vt: bigint): number {
  if (vt <= 0n) return 0;
  return Number(vq) / Number(vt);
}

function liquidation(tokens: bigint, vq: bigint, vt: bigint, rq: bigint, txFee: bigint): number {
  if (tokens <= 0n || vt <= 0n) return 0;
  // Cap the gross quote at the real reserve: the harness rejects a
  // sell whose quote exceeds it, so an uncapped mark overstates
  // equity on thin curves and makes adds chase phantom profits.
  const gross = Math.min((Number(tokens) * Number(vq)) / (Number(vt) + Number(tokens)), Number(rq));
  return gross * FEE_KEEP - Number(txFee);
}

export function createStrategy(p: Params) {
  const tapes = new Map<Pubkey, Tape>();
  const tickets = new Map<Pubkey, Ticket>();
  const boughtByMint = new Map<Pubkey, number>();
  const pendingSleeve = new Map<Pubkey, Sleeve>();
  let countedMints = 0;
  let peakEquity = 0;

  function tapeFor(mint: Pubkey, slot: number): Tape {
    let t = tapes.get(mint);
    if (!t) {
      t = {
        born: slot, creator: '', devSold: false, firstPrice: 0, lastPrice: 0,
        peakPrice: 0, peakReserveSol: 0, lastTradeSlot: slot, flow: [], creatorBuySol: 0, recordedReserveSol: 0, cohortSlot: -1, done: false, exitRecordedSol: 0, outsideBuyers: new Set<Pubkey>(), entries: 0, lastExitSlot: -1e9,
      };
      tapes.set(mint, t);
    }
    return t;
  }

  function ingest(state: BotState, batch: Batch): void {
    for (const e of batch.events) {
      if (e.event === 'CreateEvent') {
        const t = tapeFor(e.mint, e.slot);
        t.born = e.slot;
        t.creator = e.creator;
        const px = priceOf(BigInt(e.virtual_quote_reserves), BigInt(e.virtual_token_reserves));
        t.firstPrice = px;
        t.lastPrice = px;
        t.peakPrice = px;
        t.lastTradeSlot = e.slot;
      } else if (e.event === 'TradeEvent') {
        const t = tapeFor(e.mint, e.slot);
        if (!t.creator) t.creator = e.creator;
        const amt = Number(BigInt(e.sol_amount));
        const px = priceOf(BigInt(e.virtual_quote_reserves), BigInt(e.virtual_token_reserves));
        if (t.firstPrice === 0) t.firstPrice = px;
        t.lastPrice = px;
        if (px > t.peakPrice) t.peakPrice = px;
        const res = Number(BigInt(e.real_quote_reserves)) / SOL;
        if (res > t.peakReserveSol) t.peakReserveSol = res;
        t.recordedReserveSol = res;
        if (t.cohortSlot < 0 && res >= 15 && e.slot - t.born <= 60) t.cohortSlot = e.slot;
        t.lastTradeSlot = e.slot;
        if (e.user === t.creator && e.is_buy) t.creatorBuySol += amt / SOL;
        if (e.is_buy && e.user !== t.creator) t.outsideBuyers.add(e.user);
        if (e.user === t.creator && !e.is_buy) {
          t.devSold = true;
        } else {
          t.flow.push({ slot: e.slot, net: e.is_buy ? amt : -amt, buyer: e.is_buy ? e.user : null });
        }
        if (t.flow.length > 900) t.flow.splice(0, t.flow.length - 900);
      }
    }
    for (const f of batch.fills) {
      if (f.status !== 'filled') continue;
      if (f.side === 'buy') {
        let tk = tickets.get(f.mint);
        if (!tk) {
          tk = { sleeve: pendingSleeve.get(f.mint) ?? 'late', openedSlot: f.slot, entryReserveSol: 0, entryRecordedSol: 0, peakRecordedSol: 0, peakReserveSol: 0, spent: 0, peakEquity: 1, locked: false, lockStage: 0 };
          tickets.set(f.mint, tk);
        }
        tk.spent += Number(BigInt(f.quote_lamports));
        const prevBought = boughtByMint.get(f.mint) ?? 0;
        const nextBought = prevBought + Number(BigInt(f.quote_lamports));
        boughtByMint.set(f.mint, nextBought);
        if (prevBought < 10_000_000 && nextBought >= 10_000_000) countedMints += 1;
      } else if (!state.positions.has(f.mint)) {
        tickets.delete(f.mint);
      }
    }
    for (const mint of [...tickets.keys()]) {
      if (!state.positions.has(mint)) tickets.delete(mint);
    }
  }

  function flowStats(t: Tape, now: number, window: number): { net: number; buyers: number } {
    let net = 0;
    const bs = new Set<Pubkey>();
    for (let i = t.flow.length - 1; i >= 0; i--) {
      const f = t.flow[i];
      if (f.slot < now - window) break;
      net += f.net;
      if (f.buyer) bs.add(f.buyer);
    }
    return { net, buyers: bs.size };
  }

  function priceAgo(t: Tape, now: number, window: number): number {
    // Price ~window slots ago from the flow-implied path is not kept;
    // use peak-relative runup proxy: firstPrice for young coins.
    void now; void window;
    return t.firstPrice;
  }

  function burstQualifies(t: Tape, reserveSol: number, now: number): boolean {
    // Launch-cohort rider, real-time version (lab/study9.mjs): the
    // trigger knowable at entry is recorded reserve >= 15 SOL
    // within 60 slots of birth, creator buys <= 1.5 SOL (whale
    // creators dump), >= 4 outside buyers — +10% first-touch EV at
    // recorded prices (n=69), the only launch trigger that survives
    // fees. 27 of 35 completions finish in their birth slot, so
    // cohort membership, not completion chasing, is the signal.
    // One re-entry is allowed when the recorded reserve makes a
    // new high 20% above the exit level (second ride).
    if (t.cohortSlot < 0) return false;
    const age = now - t.born;
    if (t.entries === 0) {
      if (age > p.bMaxAgeSlots) return false;
    } else {
      if (age > 600) return false;
      if (t.exitRecordedSol <= 0 || t.recordedReserveSol < t.exitRecordedSol * 1.2) return false;
    }
    if (t.creatorBuySol > 1.5) return false;
    if (t.outsideBuyers.size < 4) return false;
    if (t.recordedReserveSol < p.bMinReserveSol || t.recordedReserveSol > p.bMaxReserveSol) return false;
    if (t.entries >= p.bMaxEntriesPerCoin) return false;
    if (now - t.lastExitSlot < p.bReentryCooldown) return false;
    if (t.peakPrice > 0 && t.lastPrice / t.peakPrice < 0.8) return false;
    return true;
  }

  function midQualifies(t: Tape, reserveSol: number, now: number): boolean {
    if (t.devSold || t.done) return false;
    if (reserveSol < p.mMinReserveSol || reserveSol > p.mMaxReserveSol) return false;
    if (t.peakPrice <= 0 || t.lastPrice / t.peakPrice < p.mFromPeakMin) return false;
    const f150 = flowStats(t, now, 150);
    if (f150.net < p.mFlow150Min * SOL || f150.buyers < p.mBuyers150Min) return false;
    return true;
  }

  function lateQualifies(t: Tape, reserveSol: number, now: number): boolean {
    if (t.devSold || t.done) return false;
    if (reserveSol < p.lMinReserveSol || reserveSol > 84) return false;
    if (t.peakPrice <= 0 || t.lastPrice / t.peakPrice < p.lFromPeakMin) return false;
    const f150 = flowStats(t, now, 150);
    if (f150.net < p.lFlow150Min * SOL || f150.buyers < p.lBuyers150Min) return false;
    return true;
  }

  function onBatch(state: BotState, batch: Batch): OrderInput[] {
    ingest(state, batch);
    const now = state.slot;
    const orders: OrderInput[] = [];
    const txFee = state.txFeeLamports();
    const cap = state.hello.caps.max_orders_per_batch;

    let equity = Number(state.cash);
    for (const [mint, pos] of state.positions) {
      const c = state.curves.get(mint);
      if (c) equity += Math.max(0, liquidation(pos.token_amount, c.virtual_quote_reserves, c.virtual_token_reserves, c.real_quote_reserves, txFee));
    }
    if (equity > peakEquity) peakEquity = equity;
    else peakEquity = Math.max(equity, peakEquity * 0.99998);
    const dd = peakEquity > 0 ? (peakEquity - equity) / peakEquity : 0;
    const ddScale = dd > p.ddHalveAt ? 0.5 : 1;
    const entriesOpen = dd <= p.ddStopAt;
    const stakeScale = Math.min(p.stakeScaleMax, Math.max(p.stakeScaleMin, equity / (10 * SOL)));

    const freeCash = Number(state.freeCashLamports());
    const cashFloor = p.cashReserveSol * SOL;
    let slotsUsed = state.committedPositionCount();
    const maxSlots = Math.min(5, state.hello.caps.max_open_positions);
    const mainSlotLimit = countedMints >= p.slotReserveUntilCounted ? maxSlots : maxSlots - 1;

    const pushBuy = (mint: Pubkey, wantLamports: number): boolean => {
      if (orders.length >= cap) return false;
      const maxBuy = Number(state.maxBuyLamports(mint)) * 0.99;
      const spend = Math.min(wantLamports * ddScale, maxBuy, Math.max(0, freeCash - cashFloor));
      if (spend < p.minTicketSol * SOL) return false;
      orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(spend)), max_slippage_bps: p.buySlippageBps });
      return true;
    };
    const pushSell = (mint: Pubkey, tokens: bigint): boolean => {
      if (orders.length >= cap || tokens <= 0n) return false;
      for (const pend of state.pending.values()) {
        if (pend.order.mint === mint && pend.order.side === 'sell') return false;
      }
      if (orders.some((o) => o.side === 'sell' && o.mint === mint)) return false;
      orders.push({ side: 'sell', mint, token_amount: tokens, max_slippage_bps: p.sellSlippageBps });
      return true;
    };

    const openBy = { burst: 0, mid: 0, late: 0, breadth: 0 } as Record<Sleeve, number>;
    for (const tk of tickets.values()) openBy[tk.sleeve] += 1;

    for (const [mint, pos] of state.positions) {
      const c = state.curves.get(mint);
      const t = tapes.get(mint);
      if (!c || c.complete) continue;
      let tk = tickets.get(mint);
      if (!tk) {
        tk = { sleeve: pendingSleeve.get(mint) ?? 'late', openedSlot: now, entryReserveSol: 0, entryRecordedSol: 0, peakRecordedSol: 0, peakReserveSol: 0, spent: Number(pos.cost_lamports), peakEquity: 1, locked: false, lockStage: 0 };
        tickets.set(mint, tk);
      }
      const value = liquidation(pos.token_amount, c.virtual_quote_reserves, c.virtual_token_reserves, c.real_quote_reserves, txFee);
      const cost = Number(pos.cost_lamports);
      const eq = cost > 0 ? value / cost : 1;
      if (eq > tk.peakEquity) tk.peakEquity = eq;
      const reserveSol = Number(c.real_quote_reserves) / SOL;
      if (reserveSol > tk.peakReserveSol) tk.peakReserveSol = reserveSol;
      const recSol = t ? t.recordedReserveSol : reserveSol;
      if (recSol > tk.peakRecordedSol) tk.peakRecordedSol = recSol;
      const held = now - tk.openedSlot;

      let exitAll = false;
      if (tk.sleeve === 'breadth') {
        if (eq >= p.breadthExitUp || eq <= p.breadthExitDown || held > p.breadthMaxHold) exitAll = true;
      } else if (tk.sleeve === 'burst') {
        if (eq <= p.bStopEq) exitAll = true;
        if (tk.locked && eq <= tk.peakEquity * (1 - p.bTrailGiveBack)) exitAll = true;
        if (tk.peakRecordedSol > 0 && recSol <= tk.peakRecordedSol * (1 - p.bReserveTrail)) exitAll = true;
        if (held > p.bMaxHoldSlots) exitAll = true;
        if (held > 500 && eq < 1.2 && tk.lockStage === 0) exitAll = true;
        if (t && now - t.lastTradeSlot > 200) exitAll = true;
      } else if (tk.sleeve === 'mid') {
        if (eq <= p.mStopEq) exitAll = true;
        if (held > p.mFaderSlots && tk.entryReserveSol > 0 && tk.peakReserveSol < tk.entryReserveSol * 1.15 && eq < 1.05) exitAll = true;
        if (tk.locked && eq <= tk.peakEquity * (1 - p.mTrailGiveBack)) exitAll = true;
        if (tk.peakReserveSol > 0 && reserveSol <= tk.peakReserveSol * (1 - p.mReserveTrail)) exitAll = true;
        if (held > p.mMaxHoldSlots) exitAll = true;
        if (t && now - t.lastTradeSlot > p.staleSlots) exitAll = true;
      } else {
        if (eq <= p.lStopEq) exitAll = true;
        if (tk.locked && eq <= tk.peakEquity * (1 - p.lTrailGiveBack)) exitAll = true;
        if (tk.peakReserveSol > 0 && reserveSol <= tk.peakReserveSol * (1 - p.lReserveTrail)) exitAll = true;
        if (held > p.lMaxHoldSlots) exitAll = true;
        if (t && now - t.lastTradeSlot > 400) exitAll = true;
      }

      if (exitAll && pushSell(mint, pos.token_amount)) {
        if (t && tk.sleeve !== 'breadth') { t.lastExitSlot = now; t.exitRecordedSol = recSol; if (tk.sleeve !== 'burst') t.done = true; }
        slotsUsed -= 1;
        openBy[tk.sleeve] -= 1;
        continue;
      }

      if (tk.sleeve === 'burst') {
        // Tranche profit-taking: sells fill while recorded flow is
        // still buying; a single stop-loss sell fills into the dump
        // at gap prices. Sell 30% at equity 1.35, 30% more at 1.8,
        // then trail the rest.
        if (tk.lockStage === 0 && eq >= 1.35) {
          const part = (pos.token_amount * 300n) / 1000n;
          if (pushSell(mint, part)) { tk.lockStage = 1; tk.locked = true; tk.peakEquity = eq; }
        } else if (tk.lockStage === 1 && eq >= 1.8) {
          const part = (pos.token_amount * 300n) / 1000n;
          if (pushSell(mint, part)) { tk.lockStage = 2; tk.peakEquity = eq; }
        }
      }
      if (tk.sleeve === 'late' && !tk.locked && eq >= p.lLockEq) {
        const part = (pos.token_amount * BigInt(Math.round(p.lLockShare * 1000))) / 1000n;
        if (pushSell(mint, part)) { tk.locked = true; tk.peakEquity = eq; }
      }
      if (tk.sleeve === 'mid' && !tk.locked && eq >= p.mLockEq) {
        const part = (pos.token_amount * BigInt(Math.round(p.mLockShare * 1000))) / 1000n;
        if (pushSell(mint, part)) { tk.locked = true; tk.peakEquity = eq; }
      }

      if (!entriesOpen || orders.length >= cap) continue;
      if (tk.sleeve === 'burst') {
        // Adds follow recorded progress only: own buys inflate the
        // marked reserve, so gating on it creates a reflexive chase
        // (diag6: 1.6 SOL built in 30 slots into a collapse). Cap
        // cumulative spend at 60% of recorded reserve growth since
        // entry plus a probe allowance.
        const target = Math.min(p.bTargetMaxSol, p.bTargetBaseSol + p.bTargetReserveFrac * recSol) * stakeScale * SOL;
        const growthCap = (0.5 * Math.max(0, recSol - tk.entryRecordedSol) + 0.35) * stakeScale * SOL;
        const effTarget = Math.min(target, growthCap);
        const progressing = tk.peakRecordedSol <= 0 || recSol >= tk.peakRecordedSol * 0.97;
        if (tk.spent < effTarget && eq >= p.bAddMinEq && progressing) pushBuy(mint, effTarget - tk.spent);
      } else if (tk.sleeve === 'mid') {
        const target = Math.min(p.mTargetMaxSol, p.mTargetBaseSol + p.mTargetReserveFrac * recSol) * stakeScale * SOL;
        const growthCap = (0.7 * Math.max(0, recSol - tk.entryRecordedSol) + 0.8) * stakeScale * SOL;
        const effTarget = Math.min(target, growthCap);
        if (tk.spent < effTarget && eq >= p.mAddMinEq) pushBuy(mint, effTarget - tk.spent);
      } else if (tk.sleeve === 'late') {
        const target = (recSol >= 60 ? p.lTier60TargetSol : p.lBuildTargetSol) * stakeScale * SOL;
        if (tk.spent < target && eq >= p.lAddMinEq && reserveSol >= p.lMinReserveSol) pushBuy(mint, target - tk.spent);
      }
    }

    if (entriesOpen && slotsUsed < mainSlotLimit) {
      const cands: { mint: Pubkey; sleeve: Sleeve; score: number; reserveSol: number }[] = [];
      for (const [mint, c] of state.curves) {
        if (c.complete || state.positions.has(mint)) continue;
        const t = tapes.get(mint);
        if (!t) continue;
        const reserveSol = Number(c.real_quote_reserves) / SOL;
        if (p.bMaxConcurrent > 0 && burstQualifies(t, reserveSol, now)) {
          const age = now - t.born;
          const f30 = flowStats(t, now, 30).net / SOL;
          cands.push({ mint, sleeve: 'burst', score: 3000 - age + f30 * 10, reserveSol });
        } else if (p.mMaxConcurrent > 0 && midQualifies(t, reserveSol, now)) {
          cands.push({ mint, sleeve: 'mid', score: 2000 + reserveSol, reserveSol });
        } else if (lateQualifies(t, reserveSol, now)) {
          cands.push({ mint, sleeve: 'late', score: 1000 + reserveSol, reserveSol });
        }
      }
      cands.sort((a, b) => b.score - a.score || (a.mint < b.mint ? -1 : 1));
      for (const cand of cands) {
        if (slotsUsed >= mainSlotLimit || orders.length >= cap) break;
        if (cand.sleeve === 'burst' && openBy.burst >= p.bMaxConcurrent) continue;
        if (cand.sleeve === 'mid' && openBy.mid >= p.mMaxConcurrent) continue;
        const want = (cand.sleeve === 'burst' ? p.bProbeSol : cand.sleeve === 'mid' ? p.mProbeSol : p.lFirstSol) * stakeScale * SOL;
        if (pushBuy(cand.mint, want)) {
          slotsUsed += 1;
          openBy[cand.sleeve] += 1;
          pendingSleeve.set(cand.mint, cand.sleeve);
          const t = tapes.get(cand.mint);
          if (t) t.entries += 1;
          const recRes = t ? t.recordedReserveSol : cand.reserveSol;
          tickets.set(cand.mint, {
            sleeve: cand.sleeve, openedSlot: now, entryReserveSol: cand.reserveSol, entryRecordedSol: recRes, peakRecordedSol: recRes, peakReserveSol: cand.reserveSol,
            spent: 0, peakEquity: 1, locked: false, lockStage: 0,
          });
        }
      }
    }

    if (entriesOpen && countedMints < p.breadthTarget) {
      if (openBy.breadth < p.breadthSlots && slotsUsed < maxSlots) {
        const bc: { mint: Pubkey; score: number }[] = [];
        for (const [mint, c] of state.curves) {
          if (c.complete || state.positions.has(mint)) continue;
          if ((boughtByMint.get(mint) ?? 0) >= 10_000_000) continue;
          const t = tapes.get(mint);
          if (!t || t.devSold) continue;
          const age = now - t.born;
          const reserveSol = Number(c.real_quote_reserves) / SOL;
          if (age > 3000 || reserveSol < 0.3) continue;
          if (t.firstPrice <= 0 || t.lastPrice / t.firstPrice > 2.0) continue;
          const f150 = flowStats(t, now, 150);
          bc.push({ mint, score: f150.net / SOL - age / 10000 });
        }
        bc.sort((a, b) => b.score - a.score || (a.mint < b.mint ? -1 : 1));
        for (const cand of bc) {
          if (openBy.breadth >= p.breadthSlots || slotsUsed >= maxSlots || orders.length >= cap) break;
          if (pushBuy(cand.mint, p.breadthTicketSol * SOL)) {
            openBy.breadth += 1;
            slotsUsed += 1;
            tickets.set(cand.mint, {
              sleeve: 'breadth', openedSlot: now, entryReserveSol: 0, entryRecordedSol: 0, peakRecordedSol: 0, peakReserveSol: 0, spent: 0, peakEquity: 1, locked: false, lockStage: 0,
            });
          }
        }
      }
    }

    return orders;
  }

  return { onBatch };
}
