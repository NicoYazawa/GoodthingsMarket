export function Price({ value, className = '' }: { value: number; className?: string }) {
  return (
    <span className={`num font-semibold text-accent ${className}`}>
      <span className="text-[0.75em] mr-0.5">¥</span>
      {value.toFixed(2)}
    </span>
  );
}
