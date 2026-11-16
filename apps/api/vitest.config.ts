import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    // NestJS DI 需要 emitDecoratorMetadata；esbuild 不支持，用 SWC 转换 TS（含装饰器元数据）
    swc.vite({
      jsc: {
        parser: { syntax: 'typescript', decorators: true },
        transform: { legacyDecorator: true, decoratorMetadata: true },
      },
    }),
  ],
  test: {
    globals: true,
    environment: 'node',
    // 所有测试文件共享同一测试库，resetDb 会互相 TRUNCATE——必须串行执行文件
    fileParallelism: false,
    include: ['test/**/*.spec.ts', 'test/**/*.e2e-spec.ts', 'src/**/*.spec.ts'],
    globalSetup: './test/global-setup.ts',
    setupFiles: ['./test/setup-env.ts'],
    hookTimeout: 60_000,
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'html'],
      include: ['src/**/*.ts'],
      exclude: ['src/generated/**', '**/*.module.ts', 'src/main.ts', 'src/load-env.ts', 'src/env.ts', '**/*.spec.ts'],
      thresholds: { lines: 80, functions: 80, statements: 80, branches: 70 },
    },
  },
});