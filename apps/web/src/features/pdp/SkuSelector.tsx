import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SkuPublic } from '@gm/shared';

/** 后端 specName 是单字符串，这里按 '/' 解释为多个维度（如 奶油白/1.8m）。 */
export function resolveSku(skus: SkuPublic[], selection: (string | null)[]): SkuPublic | null {
  const dimensionCount = skus[0]?.specName.split('/').length ?? 0;
  if (dimensionCount === 0) return null;
  const dims = selection.filter((value): value is string => value !== null);
  if (dims.length !== dimensionCount) return null;
  const joined = dims.join('/');
  return skus.find((sku) => sku.specName === joined) ?? null;
}

function buildDimensions(skus: SkuPublic[]): string[][] {
  const dimensions: string[][] = [];
  for (const sku of skus) {
    sku.specName.split('/').forEach((part, index) => {
      const values = dimensions[index] ?? (dimensions[index] = []);
      if (!values.includes(part)) values.push(part);
    });
  }
  return dimensions;
}

export interface SkuSelectorProps {
  skus: SkuPublic[];
  value: string | null;
  onChange: (skuId: string | null) => void;
}

export function SkuSelector({ skus, value, onChange }: SkuSelectorProps) {
  const { t } = useTranslation();
  const dimensions = useMemo(() => buildDimensions(skus), [skus]);
  const [selection, setSelection] = useState<(string | null)[]>(() => dimensions.map(() => null));

  // 外部 value 回填（父级恢复选择）→ 同步；value 为 null 可能是用户在组件内取消某个维度，
  // 此时不能清空其他已选维度（产品切换由父级以 key 重挂载处理）。
  useEffect(() => {
    if (value === null) return;
    const sku = skus.find((item) => item.id === value);
    if (!sku) return;
    const parts = sku.specName.split('/');
    setSelection((prev) => (prev.every((item, index) => item === parts[index]) ? prev : parts));
  }, [value, skus]);

  function pick(dimensionIndex: number, dimensionValue: string) {
    const next = selection.map((current, index) =>
      index === dimensionIndex ? (current === dimensionValue ? null : dimensionValue) : current,
    );
    setSelection(next);
    onChange(resolveSku(skus, next)?.id ?? null);
  }

  function isAvailable(dimensionIndex: number, dimensionValue: string): boolean {
    return skus.some((sku) => {
      const parts = sku.specName.split('/');
      if (parts[dimensionIndex] !== dimensionValue) return false;
      return selection.every(
        (selected, index) => index === dimensionIndex || selected === null || parts[index] === selected,
      );
    });
  }

  function dimensionLabel(index: number): string {
    if (dimensions.length >= 2) {
      if (index === 0) return t('pdp.color');
      if (index === 1) return t('pdp.size');
    }
    return t('pdp.specName');
  }

  return (
    <div className="space-y-4">
      {dimensions.map((values, dimensionIndex) => (
        <div key={dimensionIndex}>
          <div className="mb-2 text-sm font-semibold text-ink">
            {dimensionLabel(dimensionIndex)}：
            <span className="font-normal text-ink-2">{selection[dimensionIndex] ?? t('pdp.unselected')}</span>
          </div>
          <div role="radiogroup" aria-label={dimensionLabel(dimensionIndex)} className="flex flex-wrap gap-2">
            {values.map((dimensionValue) => {
              const checked = selection[dimensionIndex] === dimensionValue;
              const available = isAvailable(dimensionIndex, dimensionValue);
              return (
                <button
                  key={dimensionValue}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  disabled={!available}
                  onClick={() => pick(dimensionIndex, dimensionValue)}
                  className={`rounded-card border px-3 py-1.5 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    checked ? 'border-brand bg-brand-soft font-semibold text-brand' : 'border-line text-ink-2 hover:border-brand'
                  }`}
                >
                  {dimensionValue}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
