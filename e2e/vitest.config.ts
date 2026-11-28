import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.e2e.ts'],
    globalSetup: ['src/globalSetup.ts'],
    fileParallelism: false,
    testTimeout: 120000,
    hookTimeout: 180000
  }
});
