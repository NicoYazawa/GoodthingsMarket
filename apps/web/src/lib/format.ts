/** 订单/时间线展示用的本地化日期时间（zh-CN / en-US）。 */
export function formatDateTime(iso: string, lang: string): string {
  const locale = lang === 'zh-CN' ? 'zh-CN' : 'en-US';
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}
