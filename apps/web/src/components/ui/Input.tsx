import type { InputHTMLAttributes, Ref } from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  /** React 19：函数组件可直接接收 ref prop（react-hook-form register 的 ref 需要落到 input 上） */
  ref?: Ref<HTMLInputElement>;
}

export function Input({ label, error, id, className, ref, ...rest }: InputProps) {
  const inputId = id ?? (label ? `input-${label}` : undefined);
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-ink">
          {label}
        </label>
      )}
      <input
        id={inputId}
        ref={ref}
        aria-invalid={error ? true : undefined}
        // 调用方 className 追加而非覆盖组件样式类
        className={`h-10 rounded-card border bg-card px-3 text-sm outline-none focus-visible:outline-2 focus-visible:outline-accent ${
          error ? 'border-danger' : 'border-line'
        } ${className ?? ''}`}
        {...rest}
      />
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
