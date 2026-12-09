import { useSyncExternalStore } from 'react';

export type Scheme = 'light' | 'dark';

function read(): Scheme {
  return document.documentElement.dataset['theme'] === 'dark' ? 'dark' : 'light';
}

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => {
    observer.disconnect();
  };
}

/**
 * Текущая тема (data-theme на <html>: её ведут index.html и src/theme.ts — Telegram или системная). Нужна там, где
 * CSS не достаёт: стиль подложки карты (светлый / тёмный).
 */
export function useScheme(): Scheme {
  return useSyncExternalStore(subscribe, read, () => 'light');
}
