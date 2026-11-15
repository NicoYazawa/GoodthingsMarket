import { enUS, zhCN } from '@gm/shared';

/** 错误码 → 当前语言文案（复用 @gm/shared 的 errors 段，不重复造词典）。 */
export function errorMessage(lang: string, code: string): string {
  const dict = lang === 'zh-CN' ? zhCN : enUS;
  const errors = dict.errors as Record<string, string>;
  return errors[code] ?? dict.errors.INTERNAL_ERROR;
}
