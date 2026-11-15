/**
 * 只接受站内相对路径作为登录后回跳目标，防止 `?redirect=` 变成外部跳转或报错路径。
 * 拒绝 `//host`、反斜杠与绝对 URL；其余非法输入回落到首页。
 */
export function safeRedirect(raw: string | null | undefined, fallback = '/'): string {
  if (!raw) return fallback;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return fallback;
  return raw;
}
