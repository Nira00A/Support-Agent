import { defineConfig } from 'vitest/config';

// Most tests write to a real database, and the slowest Windows machines take seconds over that.
export default defineConfig({ test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 30_000 } });
