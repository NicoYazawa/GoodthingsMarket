import { useTranslation } from 'react-i18next';

const COLUMNS = [
  { title: 'guide', links: ['guide1', 'guide2', 'guide3', 'guide4'] },
  { title: 'shipping', links: ['shipping1', 'shipping2', 'shipping3', 'shipping4'] },
  { title: 'service', links: ['service1', 'service2', 'service3', 'service4'] },
  { title: 'about', links: ['about1', 'about2', 'about3', 'about4'] },
] as const;

// 链接为静态占位（对照 prototype 的 href="#"）：M2 只有买家端四个页面，这些栏目页不在范围内。
export function Footer() {
  const { t } = useTranslation();
  return (
    <footer className="bg-brand-deep text-white">
      <div className="mx-auto grid max-w-[1240px] grid-cols-[1.6fr_repeat(4,1fr)] gap-10 px-8 py-12">
        <div>
          <div className="text-xl font-bold">{t('common.appName')}</div>
          <p className="mt-2 text-sm text-white/70">{t('common.appTagline')}</p>
        </div>
        {COLUMNS.map((col) => (
          <div key={col.title}>
            <h4 className="mb-3 text-sm font-semibold">{t(`footer.${col.title}`)}</h4>
            <ul className="space-y-2 text-sm text-white/70">
              {col.links.map((key) => (
                <li key={key}>
                  <a href="#" className="hover:text-white">
                    {t(`footer.${key}`)}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="flex flex-col items-center gap-1 border-t border-white/10 py-4 text-center text-xs text-white/50">
        <span>{t('footer.copyright')}</span>
        <span>{t('footer.icp')}</span>
      </div>
    </footer>
  );
}
