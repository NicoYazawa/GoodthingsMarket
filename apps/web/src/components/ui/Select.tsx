import type { SelectHTMLAttributes } from 'react';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: ReadonlyArray<{ value: string; label: string }>;
}

export function Select({ label, options, id, className, ...rest }: SelectProps) {
  const selectId = id ?? (label ? `select-${label}` : undefined);
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={selectId} className="text-sm font-medium text-ink">
          {label}
        </label>
      )}
      <select
        id={selectId}
        // 调用方 className 追加而非覆盖组件样式类
        className={`h-10 rounded-card border border-line bg-card px-3 text-sm outline-none focus-visible:outline-2 focus-visible:outline-accent ${className ?? ''}`}
        {...rest}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
