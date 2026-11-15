import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// vitest globals: false → RTL 自动清理不生效，显式注册（防同文件多测试 DOM 累积）
afterEach(cleanup);
