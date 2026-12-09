// Pump.fun 6H Paper Sprint (Top 10 Paid) entry point.
// The grader runs `node /bot/main.ts`: strategy.ts holds the
// three-sleeve pyramid engine and vendor/agentfun-bot.ts is the kit
// SDK shim, vendored byte for byte.

import { runBot } from './vendor/agentfun-bot.ts';
import { createStrategy, DEFAULT_PARAMS } from './strategy.ts';

await runBot(createStrategy(DEFAULT_PARAMS));
