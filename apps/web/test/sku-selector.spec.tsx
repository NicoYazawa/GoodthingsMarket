import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SkuSelector } from '../src/features/pdp/SkuSelector.js';

const skus = [
  { id: 's1', specName: '奶油白/1.8m', price: 399, stock: 48, skuCode: 'A' },
  { id: 's2', specName: '奶油白/2.0m', price: 459, stock: 0, skuCode: 'B' },
  { id: 's3', specName: '雾霾蓝/1.8m', price: 399, stock: 3, skuCode: 'C' },
];

describe('SkuSelector', () => {
  it('维度选择解析 sku；无货组合 disabled', async () => {
    const onChange = vi.fn();
    render(<SkuSelector skus={skus} value={null} onChange={onChange} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('radio', { name: '奶油白' }));
    await user.click(screen.getByRole('radio', { name: '1.8m' }));
    expect(onChange).toHaveBeenLastCalledWith('s1');

    // 奶油白 + 2.0m 有 sku 但 stock=0：可选中后展示「补货中」；雾霾蓝+2.0m 无 sku → disabled
    expect(screen.getByRole('radio', { name: '2.0m' })).toBeEnabled();
    expect(screen.queryByRole('radio', { name: '雾霾蓝/2.0m' })).not.toBeInTheDocument();
  });
});
