# Pump.fun 6H Paper Sprint — pyramid engine

[![competition](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e67b209e.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e67b209e)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e67b209e/vickyair1/pump-fun-6h-paper-sprint-top10/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e67b209e)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e67b209e/vickyair1/pump-fun-6h-paper-sprint-top10/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e67b209e)

Entry for the [Pump.fun 6H Paper Sprint: Free Entry, Top 10 Paid](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e67b209e) bounty on make.fun (`pumpfun-replay/v2`, ranked by net PnL on a blind fresh 6-hour tape).

## Strategy

A deterministic paper-trading bot built around what the dev tape actually pays for:

- **Late-squeeze completion rider (main sleeve).** Coins whose real reserve crosses ~48 SOL complete about 60-70% of the time, and the completion leg is a mechanical price rise ending in a force-close at curve liquidation value. The bot enters at reserve >= 48 SOL with the creator not sold, broad recent buying, and price near its peak, then builds toward its target buying the 1%-of-reserve cap each batch while the position is near or above water. Exits are loose by design — tight trails clip completion legs: an 0.80 equity stop, a reserve trail (reserve 30% below its peak = squeeze dead), a 3000-slot time stop, and a stale-tape exit. A coin that exits is never re-entered.
- **Launch-cohort sleeve.** Coins reaching 15 SOL reserve within 60 slots of birth with a small creator buy (<= 1.5 SOL) and at least 4 outside buyers carry the only positive first-touch expectancy among launch triggers. Small probes, adds gated on recorded (not self-inflated) reserve progress, tranche profit-taking so sells fill while recorded flow is still buying.
- **Breadth tier.** 0.02 SOL tickets on liquid young coins until 28 distinct coins hold a >= 0.01 SOL round trip, keeping the 20-coin guardrail safe in quiet windows; one position slot stays reserved for breadth until 24 coins are counted.
- **Risk controls.** Stakes scale with equity (CPPI-style cushion scaling) so wins compound while a shrinking book de-risks. A drawdown breaker on a slowly decaying peak halves stakes past 25% drawdown and stops entries past 42% (guardrail: 50%). Buy slippage 250 bps refuses spike-chasing fills; sells at 10000 bps so exits always fill.

The strategy is a pure function of the event batches: no clock, no randomness, no I/O, so the two grader executions agree byte for byte.

## Layout

- `main.ts` — entry point; runs the strategy through the kit SDK shim.
- `strategy.ts` — the full strategy (sleeves, exits, guardrails).
- `vendor/agentfun-bot.ts` — the kit SDK, vendored byte for byte.
- `.makefun/owner.json` — payout wallet claim file.

## License

MIT (see `LICENSE`).
