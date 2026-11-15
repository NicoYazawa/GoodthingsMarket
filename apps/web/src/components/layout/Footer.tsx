import { useTranslation } from 'react-i18next';

const LINK_COLS = ['guide', 'shipping', 'service', 'about'] as const;

export function Footer() {
  const { t } = useTranslation();
  return (
    <footer className="bg-brand-deep text-white">
      <div className="mx-auto grid max-w-[1240px] grid-cols-[1.6fr_repeat(4,1fr)] gap-10 px-8 py-12">
        <div>
          <div className="text-xl font-bold">{t('common.appName')}</div>
          <p className="mt-2 text-sm text-white/70">{t('common.appTagline')}</p>
        </div>
        {LINK_COLS.map((col) => (
          <div key={col}>
            <h4 className="mb-3 text-sm font-semibold">{t(`footer.${col}`)}</h4>
            <ul className="space-y-2 text-sm text-white/70">
              <li>{t('footer.link1')}</li>
              <li>{t('footer.link2')}</li>
              <li>{t('footer.link3')}</li>
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-white/10 py-4 text-center text-xs text-white/50">
        {t('footer.icp')}
      </div>
    </footer>
  );
}
