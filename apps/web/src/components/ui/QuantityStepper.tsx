export interface QuantityStepperProps {
  value: number;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
}

export function QuantityStepper({ value, min = 1, max = 99, onChange }: QuantityStepperProps) {
  return (
    <div className="inline-flex items-center rounded-pill border border-line">
      <button
        type="button"
        aria-label="decrease"
        className="px-3 py-1 disabled:text-ink-3"
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        −
      </button>
      <span className="num w-10 text-center">{value}</span>
      <button
        type="button"
        aria-label="increase"
        className="px-3 py-1 disabled:text-ink-3"
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        +
      </button>
    </div>
  );
}
