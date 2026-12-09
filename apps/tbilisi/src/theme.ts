/**
 * Тема: светлая (A) / тёмная (B) — одна вёрстка, цвета из styles/app.css. Схему берём у Telegram (colorScheme), вне
 * Telegram — prefers-color-scheme. themeParams Telegram НЕ применяем (initTelegram({ applyTheme: false })): цвета
 * и акцент — наши, по макету; шапку и фон Telegram красим в цвет нашей страницы.
 * Первый кадр: тему до загрузки JS ставит скрипт в index.html (без вспышки светлой темы).
 */
import { getColorScheme, getWebApp, isInTelegram, isVersionAtLeast, onThemeChanged, type TgColorScheme } from '@catalog-kit/core';

/** Фон страницы по теме (= --c-page в app.css): шапка и фон Telegram, `<meta name="theme-color">`. */
export const PAGE_BG: Readonly<Record<TgColorScheme, string>> = { light: '#FAF6F1', dark: '#0E0E10' };

function applyScheme(scheme: TgColorScheme): void {
  const root = document.documentElement;
  root.dataset['theme'] = scheme;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = PAGE_BG[scheme];
  }
  const wa = isInTelegram() ? getWebApp() : null;
  if (wa && isVersionAtLeast('6.1')) {
    try {
      wa.setHeaderColor(PAGE_BG[scheme]);
      wa.setBackgroundColor(PAGE_BG[scheme]);
    } catch {
      /* старый клиент Telegram — остаются его цвета */
    }
  }
}

/** Поставить тему сейчас и следить за сменой (Telegram — themeChanged, браузер — prefers-color-scheme). */
export function initTheme(): void {
  const sync = () => {
    applyScheme(getColorScheme());
  };
  sync();
  if (isInTelegram()) {
    onThemeChanged(sync);
  } else if (typeof window.matchMedia === 'function') {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', sync);
  }
}
