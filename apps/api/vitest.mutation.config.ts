import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// 变异测试专用：只跑纯单元测试（真实测试库，串行 mutant）
export default defineConfig({
  plugins: [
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
    include: ['test/order-state-machine.spec.ts'],
    setupFiles: ['./test/setup-env.mutation.ts'],
    fileParallelism: false,
  },
});