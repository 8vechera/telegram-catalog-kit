import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useDisableVerticalSwipes, useTelegramBackButton } from './hooks';
import { useCoreT } from './i18n';
import { XIcon } from './icons';

export interface FilterSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Липкий низ: «Сбросить» / «Показать 123». */
  footer?: ReactNode;
  /** Доп. классы <dialog> — например, по центру на десктопе: `lg:m-auto lg:max-w-lg lg:rounded-2xl`. */
  className?: string;
}

/**
 * Нижний лист на нативном <dialog> (не только для фильтров: заявка, подтверждения — `BottomSheet`):
 * фокус-ловушка, Esc и «фон» закрывают, прокрутка страницы под листом заблокирована. В Telegram —
 * кнопка «Назад» закрывает лист, свайп вниз не сворачивает Mini App, пока лист открыт. Содержимое
 * рисуется с первого открытия.
 */
export function FilterSheet({ open, onClose, title, children, footer, className = '' }: FilterSheetProps) {
  const t = useCoreT();
  const ref = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  // содержимое рисуем с первого открытия: закрытый лист на старте не тратит время на панель фильтров
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // фокус — на заголовок, а не на первую кнопку (крестик): по касанию Safari (Telegram на iPhone) рисовал
      // вокруг крестика рамку фокуса. Скринридер зачитает название листа; Tab — дальше, к крестику.
      titleRef.current?.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = prev;
    };
  }, [open]);

  useTelegramBackButton(open ? onClose : null);
  useDisableVerticalSwipes(open);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={`mx-0 mt-auto mb-0 w-full max-w-none overflow-hidden rounded-t-2xl bg-surface p-0 text-fg shadow-2xl open:animate-[sheet-in_180ms_ease-out] ${className}`}
    >
      {/* не выше полосы кнопок Telegram во весь экран (--safe-top, --tg-controls — styles/theme.css) */}
      <div className="flex max-h-[min(88dvh,calc(100dvh-var(--safe-top)-var(--tg-controls)-12px))] flex-col">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <h2 ref={titleRef} id={titleId} tabIndex={-1} className="flex-1 text-lg font-semibold outline-none">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="-mr-2 inline-flex size-10 items-center justify-center rounded-full text-hint hover:bg-field"
            aria-label={t('core.close')}
          >
            <XIcon size={20} />
          </button>
        </div>
        {/* relative: absolute-потомки (sr-only поля) живут внутри прокрутки, а не растягивают <dialog> */}
        <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4">{opened && children}</div>
        {opened && footer && (
          <div className="border-t border-line px-4 pt-3 pb-[max(0.75rem,var(--safe-bottom))]">{footer}</div>
        )}
      </div>
    </dialog>
  );
}

/** Тот же лист под общим именем — для любых нижних листов (заявка, подтверждения). */
export const BottomSheet = FilterSheet;
export type BottomSheetProps = FilterSheetProps;
