import type { ReactNode } from 'react';

/** Высота шапки (h-14) + нижняя граница — для отступа липких блоков под ней (десктоп: колонка фильтров). */
export const HEADER_OFFSET = 'top-[57px]';

export interface AppHeaderProps {
  /** Логотип по центру (обычно ссылка на главную). Размер — класс `app-header-logo` (styles/theme.css). */
  logo: ReactNode;
  /** Слева: «Назад» в браузере (в Telegram — его нативная кнопка). */
  left?: ReactNode;
  /** Справа: бейдж, переключатель языка… */
  right?: ReactNode;
}

/**
 * Шапка, закреплённая сверху при прокрутке: логотип по центру, по краям — `left` и `right`.
 *
 * Telegram во весь экран (initTelegram({ fullscreen: true })): шапка начинается под строкой состояния
 * (`--safe-top`), а её строка — это полоса кнопок Telegram «Закрыть» / «⋯» (`--tg-controls`): логотип встаёт
 * между ними, на одной линии. Размеры — `.app-header*` в styles/theme.css.
 */
export function AppHeader({ logo, left, right }: AppHeaderProps) {
  return (
    <header className="app-header sticky top-0 z-20 border-b border-line/70 bg-header/95 backdrop-blur supports-[backdrop-filter]:bg-header/85">
      <div className="app-header-row mx-auto grid max-w-[1440px] grid-cols-[1fr_auto_1fr] items-center gap-2 px-2 lg:px-6">
        <div className="flex min-w-0 items-center justify-self-start">{left}</div>
        {logo}
        <div className="flex min-w-0 items-center justify-self-end">{right}</div>
      </div>
    </header>
  );
}
