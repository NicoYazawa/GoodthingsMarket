import type { InputHTMLAttributes, Ref } from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  /** React 19：函数组件可直接接收 ref prop（react-hook-form register 的 ref 需要落到 input 上） */
  /** 外层容器 className（布局用，如 min-w-0）；input 自身用 className */
  containerClassName?: string;
  ref?: Ref<HTMLInputElement>;
}

export function Input({ label, error, id, className, containerClassName, ref, name, ...rest }: InputProps) {
  const inputId = id ?? (name ? `field-${name}` : label ? `field-${label.replace(/\s+/g, '-')}` : undefined);
  const errorId = inputId ? `${inputId}-error` : undefined;
  return (
    <div className={`flex flex-col gap-1.5 ${containerClassName ?? ''}`}>
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-ink">
          {label}
        </label>
      )}
      <input
        {...rest}
        id={inputId}
        name={name}
        ref={ref}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        // 调用方 className 追加而非覆盖组件样式类
        className={`h-10 rounded-card border bg-card px-3 text-sm outline-none focus-visible:outline-2 focus-visible:outline-accent ${
          error ? 'border-danger' : 'border-line'
        } ${className ?? ''}`}
      />
      {error && (
        <p id={errorId} role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}