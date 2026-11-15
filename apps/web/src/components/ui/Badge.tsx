import type { ReactNode } from 'react';

const tones = {
  amber: 'bg-accent-soft text-accent-strong',
  blue: 'bg-blue-soft text-blue',
  green: 'bg-brand-soft text-brand',
  gray: 'bg-line-soft text-ink-2',
  danger: 'bg-danger/10 text-danger',
} as const;

export function Badge({ tone = 'gray', children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-pill px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}>
      {children}
    </span>
  );
}
