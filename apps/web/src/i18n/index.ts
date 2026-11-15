import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { zhCN } from './zh-CN.js';
import { enUS } from './en-US.js';

export type Lang = 'zh-CN' | 'en-US';
const LANGS: readonly Lang[] = ['zh-CN', 'en-US'];

/** 读持久化语言偏好：存储不可用（隐私模式等）或脏值一律回 null。 */
export function readSavedLang(): Lang | null {
  try {
    const saved = localStorage.getItem('gm_lang');
    return saved !== null && (LANGS as readonly string[]).includes(saved) ? (saved as Lang) : null;
  } catch {
    return null;
  }
}

void i18n.use(initReactI18next).init({
  resources: {
    'zh-CN': { translation: zhCN },
    'en-US': { translation: enUS },
  },
  lng: readSavedLang() ?? 'zh-CN',
  fallbackLng: 'zh-CN',
  interpolation: { escapeValue: false },
  // 资源全部内联，同步初始化：组件首帧即可拿到译文（也让测试不必等异步 ready）
  initImmediate: false,
});

export function switchLanguage(lang: Lang): void {
  try {
    localStorage.setItem('gm_lang', lang);
  } catch {
    // 存储不可用时仅切换当前会话语言
  }
  void i18n.changeLanguage(lang);
}

export { i18n };
