import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from '../src/components/ui/Button.js';

describe('Button', () => {
  it('primary 默认；loading 时 disabled', () => {
    const { unmount } = render(<Button>Buy</Button>);
    expect(screen.getByRole('button')).toBeEnabled();
    unmount();
    // loading 时 children 被 Spinner 替换，按角色取唯一按钮
    render(<Button loading>Buy</Button>);
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('调用方 className 追加而非覆盖组件样式类', () => {
    render(<Button className="w-full">Buy</Button>);
    const cls = screen.getByRole('button').className;
    expect(cls).toContain('w-full');
    expect(cls).toContain('bg-accent'); // variant 样式仍在
    expect(cls).toContain('rounded-pill');
  });
});
