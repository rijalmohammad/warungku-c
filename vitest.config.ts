import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: [
        'config/**/*.ts',
        'src/app.ts',
        'src/middleware/**/*.ts',
        'src/core/**/*.ts',
      ],
      // Repositori Prisma & entrypoint server diuji lewat integrasi/CI, bukan unit test.
      exclude: [
        'config/products/**',
        'src/core/**/prisma-*.repository.ts',
      ],
      thresholds: {
        lines: 70,
        functions: 70,
        statements: 70,
        branches: 60,
      },
    },
  },
});
