import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Spinner } from './Spinner.js';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md';
  loading?: boolean;
  children?: ReactNode;
}

export function Button({ variant = 'primary', size = 'md', loading, disabled, children, className, ...rest }: ButtonProps) {
  const base = 'inline-flex items-center justify-center gap-2 rounded-pill font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
  const sizes = size === 'sm' ? 'px-4 py-1.5 text-sm' : 'px-6 py-2.5 text-[15px]';
  const variants =
    variant === 'primary'
      ? 'bg-accent text-white hover:bg-accent-strong'
      : variant === 'secondary'
        ? 'border border-line text-ink hover:border-brand hover:text-brand'
        : 'text-ink-2 hover:text-ink';
  return (
    // 调用方 className 追加而非覆盖组件样式类；loading 时保留 children 作为可访问名
    <button
      className={`${base} ${sizes} ${variants} ${className ?? ''}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading && <Spinner size={16} />}
      {children}
    </button>
  );
}
