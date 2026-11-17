import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SkuSelector, resolveSku } from '../src/features/pdp/SkuSelector.js';

const skus = [
  { id: 's1', specName: '奶油白/1.8m', price: 399, stock: 48, skuCode: 'A' },
  { id: 's2', specName: '奶油白/2.0m', price: 459, stock: 0, skuCode: 'B' },
  { id: 's3', specName: '雾霾蓝/1.8m', price: 399, stock: 3, skuCode: 'C' },
];

describe('SkuSelector', () => {
  it('维度选择解析唯一 sku；无 sku 的组合不可选', async () => {
    const onChange = vi.fn();
    render(<SkuSelector skus={skus} value={null} onChange={onChange} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('radio', { name: '奶油白' }));
    await user.click(screen.getByRole('radio', { name: '1.8m' }));
    expect(onChange).toHaveBeenLastCalledWith('s1');

    // 奶油白 + 2.0m 有 sku（stock=0）→ 可作为组合选择
    expect(screen.getByRole('radio', { name: '2.0m' })).toBeEnabled();

    // 换选 雾霾蓝：雾霾蓝 + 1.8m 命中 s3
    await user.click(screen.getByRole('radio', { name: '雾霾蓝' }));
    expect(onChange).toHaveBeenLastCalledWith('s3');
    // 雾霾蓝 + 2.0m 无 sku → 该维度值 disabled
    expect(screen.getByRole('radio', { name: '2.0m' })).toBeDisabled();
  });

  it('规格必选：点击已选值不会取消该维度', async () => {
    const onChange = vi.fn();
    render(<SkuSelector skus={skus} value={null} onChange={onChange} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('radio', { name: '奶油白' }));
    await user.click(screen.getByRole('radio', { name: '1.8m' }));
    expect(onChange).toHaveBeenLastCalledWith('s1');

    // 再点一次 1.8m：必选语义下不取消，仍解析为 s1
    await user.click(screen.getByRole('radio', { name: '1.8m' }));
    expect(onChange).toHaveBeenLastCalledWith('s1');
    expect(screen.getByRole('radio', { name: '奶油白' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: '1.8m' })).toHaveAttribute('aria-checked', 'true');
  });

  it('resolveSku：维度未选满返回 null', () => {
    expect(resolveSku(skus, [null, null])).toBeNull();
    expect(resolveSku(skus, ['奶油白', null])).toBeNull();
    expect(resolveSku(skus, ['奶油白', '2.0m'])?.id).toBe('s2');
    expect(resolveSku(skus, ['雾霾蓝', '2.0m'])).toBeNull();
  });
});
