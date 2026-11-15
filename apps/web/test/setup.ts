import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
// 所有用例共用同一个 i18n 实例（资源内联、同步初始化）
import '../src/i18n/index.js';

// vitest globals: false → RTL 自动清理不生效，显式注册（防同文件多测试 DOM 累积）
afterEach(cleanup);
