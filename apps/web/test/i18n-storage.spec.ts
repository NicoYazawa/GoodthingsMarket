import { afterEach, describe, expect, it, vi } from 'vitest';
import { readSavedLang } from '../src/i18n/index.js';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('readSavedLang', () => {
  it('合法值返回、脏值/空值返回 null', () => {
    localStorage.setItem('gm_lang', 'en-US');
    expect(readSavedLang()).toBe('en-US');
    localStorage.setItem('gm_lang', 'fr-FR');
    expect(readSavedLang()).toBeNull();
    localStorage.clear();
    expect(readSavedLang()).toBeNull();
  });

  it('存储抛异常（隐私模式）时回 null 而非崩溃', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(readSavedLang()).toBeNull();
  });
});
