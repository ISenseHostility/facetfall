import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: { assetsInlineLimit: 0, target: 'es2022' },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
