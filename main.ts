// Entry point for the Pump.fun 6H Paper Sprint bot. The grader
// runs `node /bot/main.ts`; all trading logic lives in
// strategy.ts and vendor/agentfun-bot.ts is the kit SDK shim,
// vendored byte for byte.

import { runBot } from './vendor/agentfun-bot.ts';
import { createStrategy, DEFAULT_PARAMS } from './strategy.ts';

await runBot(createStrategy(DEFAULT_PARAMS));
