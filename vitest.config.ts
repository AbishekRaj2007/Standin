import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'test/unit/**/*.test.ts', 'fixtures/**/*.test.ts'],
    exclude: ['**/*.e2e.test.ts', 'node_modules/**'],
  },
});
