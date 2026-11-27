import { useTranslation } from 'react-i18next';

// 栏目链接均为静态占位且无对应页面，暂时移除，只保留品牌与版权信息。
export function Footer() {
  const { t } = useTranslation();
  return (
    <footer className="bg-brand-deep text-white">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-2 px-8 py-10">
        <div className="text-xl font-bold">{t('common.appName')}</div>
        <p className="text-sm text-white/70">{t('common.appTagline')}</p>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-xs text-white/50">
        {t('footer.copyright')}
      </div>
    </footer>
  );
}
