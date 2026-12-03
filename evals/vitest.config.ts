// `npm run eval` only. The root config has no test block, so vitest's default include (*.test.*) keeps `npm test` and CI off these files.
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['evals/**/*.eval.ts'], testTimeout: 3_600_000, hookTimeout: 300_000, environment: 'node' } });
