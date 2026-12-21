import { defineConfig } from 'vitest/config';
import path from 'path';
import os from 'os';

const testDbPath = path.join(os.tmpdir(), `laundryos-test-${process.pid}.db`);
process.env.DATABASE_URL = testDbPath;

export default defineConfig({
  test: {
    environment: 'node',
    env: { DATABASE_URL: testDbPath },
    globalSetup: ['./tests/setup/global-db.ts'],
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
});
