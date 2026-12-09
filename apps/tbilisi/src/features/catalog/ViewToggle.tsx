import { List, MapIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface ViewToggleProps {
  view: 'list' | 'map';
  onChange: (v: 'list' | 'map') => void;
  /**
   * true (список) — плавающая пилюля внизу по центру экрана, под ней затухание страницы; false (карта) — только
   * пилюля: место ей даёт нижняя панель карты (над карточкой квартиры, рядом — «Где я»).
   */
  floating?: boolean;
}

/** Переключатель «Список / Карта» (макет A1 / A2). */
export function ViewToggle({ view, onChange, floating = true }: ViewToggleProps) {
  const { t } = useTranslation();
  const items = [
    { id: 'list' as const, label: t('catalog.viewList'), Icon: List },
    { id: 'map' as const, label: t('catalog.viewMap'), Icon: MapIcon },
  ];
  const pill = (
    <div
      role="group"
      aria-label={t('catalog.view')}
      className="pointer-events-auto flex gap-0.5 rounded-3xl bg-vt p-1 shadow-float dark:rounded-[14px] dark:border dark:border-line-2"
    >
      {items.map(({ id, label, Icon }) => {
        const on = view === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={on}
            onClick={() => {
              if (!on) onChange(id);
            }}
            className={`flex h-10 items-center gap-2 rounded-[20px] px-4 text-[15px] font-semibold whitespace-nowrap dark:rounded-[10px] ${
              on ? 'bg-vt-on text-vt-on-text' : 'text-vt-text'
            }`}
          >
            <Icon size={18} aria-hidden="true" />
            {label}
          </button>
        );
      })}
    </div>
  );
  if (!floating) return pill;
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-10 h-[132px] bg-linear-to-b from-page/0 to-page to-72%"
      />
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(24px+var(--safe-bottom))] z-20 flex justify-center">
        {pill}
      </div>
    </>
  );
}
