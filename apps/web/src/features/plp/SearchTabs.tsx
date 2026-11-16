import { useTranslation } from 'react-i18next';

export type PlpTab = 'standard' | 'ai';

/** 双 tab：传统搜索（结果）/ AI 导购（跳转 /assistant 页面）。 */
export function SearchTabs({ value, onChange }: { value: PlpTab; onChange: (tab: PlpTab) => void }) {
  const { t } = useTranslation();
  const tabs: { id: PlpTab; label: string }[] = [
    { id: 'standard', label: t('plp.tabStandard') },
    { id: 'ai', label: t('plp.tabAi') },
  ];
  return (
    <div role="tablist" aria-label={t('plp.tabsLabel')} className="flex gap-1 border-b border-line">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          role="tab"
          type="button"
          aria-selected={value === tab.id}
          onClick={() => onChange(tab.id)}
          className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
            value === tab.id ? 'border-brand text-brand' : 'border-transparent text-ink-2 hover:text-ink'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
