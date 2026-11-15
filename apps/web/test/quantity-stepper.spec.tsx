import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { QuantityStepper } from '../src/components/ui/QuantityStepper.js';

describe('QuantityStepper', () => {
  it('加减受 min/max 钳制并回调', async () => {
    const onChange = vi.fn();
    render(<QuantityStepper value={1} min={1} max={3} onChange={onChange} />);
    const user = userEvent.setup();
    await user.click(screen.getByLabelText('decrease'));
    expect(onChange).not.toHaveBeenCalled(); // 已在 min

    await user.click(screen.getByLabelText('increase'));
    expect(onChange).toHaveBeenCalledWith(2);

    render(<QuantityStepper value={3} min={1} max={3} onChange={onChange} />);
    await user.click(screen.getAllByLabelText('increase')[1]!);
    expect(onChange).toHaveBeenCalledTimes(1); // 已在 max，不再回调
  });
});
