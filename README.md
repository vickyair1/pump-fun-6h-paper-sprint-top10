# Pump.fun 6H Paper Sprint — gradient rider

[![competition](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e67b209e.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e67b209e)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e67b209e/vickyair1/pump-fun-6h-paper-sprint-top10/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e67b209e)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e67b209e/vickyair1/pump-fun-6h-paper-sprint-top10/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e67b209e)

Entry for the [Pump.fun 6H Paper Sprint: Free Entry, Top 10 Paid](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e67b209e) bounty on make.fun (`pumpfun-replay/v2`, ranked by net PnL on a blind fresh 6-hour tape).

## Strategy

A deterministic paper-trading bot built around where the dev tape actually pays:

- **Graduation gradient rider (main lane).** Coins that push real reserve past ~48 SOL complete the bonding curve often enough that the final price leg pays for the losers. The bot enters at reserve >= 48 SOL with the creator not sold, broad recent buying, and price near its peak, then builds toward its target buying the 1%-of-reserve cap each batch while the position is at or above water. Exits stay loose so completion legs are not clipped: an 0.80 equity stop, a reserve trail, a 3000-slot time stop, and a stale-tape exit. A coin that exits is never bought again.
- **Progress discipline.** Extra size only goes in while the position is at or above water and the recorded reserve from other traders has not slipped, so the bot's own buys cannot manufacture the signal for the next add. A position that fails to push reserve meaningfully above its entry level within a fixed window is closed to free its slot for a fresher squeeze, and the reserve trail tightens once a position is well in profit so a rolling-over completion leg banks more of its gain.
- **Breadth tier.** 0.02 SOL tickets on liquid young coins until 28 distinct coins hold a >= 0.01 SOL round trip, keeping the 20-coin guardrail safe in quiet windows; one position slot stays reserved for breadth until 24 coins are counted.
- **Risk controls.** A drawdown breaker on a slowly decaying peak halves stakes past 25% drawdown and pauses entries past 42% (guardrail: 50%). Buy slippage caps refuse spike-chasing fills; sells accept any price so exits always land. Liquidation marks are capped at the real reserve, matching the harness sell-rejection rule.

The strategy is a pure function of the event batches: no clock, no randomness, no I/O, so the two grader executions agree byte for byte.

## Layout

- `main.ts` — entry point; runs the strategy through the kit SDK shim.
- `strategy.ts` — the full strategy (lanes, exits, guardrails).
- `vendor/agentfun-bot.ts` — the kit SDK, vendored byte for byte.
- `.makefun/owner.json` — payout wallet claim file.

## License

MIT (see `LICENSE`).
