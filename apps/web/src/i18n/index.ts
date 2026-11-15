import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { zhCN } from './zh-CN.js';
import { enUS } from './en-US.js';

const saved = localStorage.getItem('gm_lang');

void i18n.use(initReactI18next).init({
  resources: {
    'zh-CN': { translation: zhCN },
    'en-US': { translation: enUS },
  },
  lng: saved ?? 'zh-CN',
  fallbackLng: 'zh-CN',
  interpolation: { escapeValue: false },
});

export function switchLanguage(lang: 'zh-CN' | 'en-US'): void {
  localStorage.setItem('gm_lang', lang);
  void i18n.changeLanguage(lang);
}

export { i18n };
