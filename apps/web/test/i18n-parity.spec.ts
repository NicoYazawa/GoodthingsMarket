import { describe, expect, it } from 'vitest';
import { zhCN } from '../src/i18n/zh-CN.js';
import { enUS } from '../src/i18n/en-US.js';

function flatten(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'object' && v !== null
      ? flatten(v as Record<string, unknown>, `${prefix}${k}.`)
      : [`${prefix}${k}`],
  );
}

describe('i18n key parity', () => {
  it('zh-CN 与 en-US 键集一致', () => {
    expect(flatten(enUS).sort()).toEqual(flatten(zhCN).sort());
  });
});
