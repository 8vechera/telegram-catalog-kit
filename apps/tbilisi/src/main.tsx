import './styles/app.css';
import './i18n';
import { getStartParam, initTelegram, isInTelegram, isTelegramLaunchHash } from '@catalog-kit/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RepoContext } from './app/repo-context';
import { createAppRouter } from './app/router';
import { listingIdFromStart } from './app/start';
import { createRepo } from './data/repo';
import { initTheme } from './theme';

/* Запуск — в async-функции (без top-level await во входном модуле): ждём SDK Telegram, потом рендер. */
async function boot(): Promise<void> {
  // SDK Telegram подгружается из index.html только внутри Telegram — дождаться его (в браузере промиса нет).
  await (window as Window & { __tgSdk?: Promise<unknown> }).__tgSdk;

  // Telegram: ready/expand, на телефоне — во весь экран. themeParams не применяем: цвета и акцент — по макету,
  // светлая/тёмная — по colorScheme Telegram; цвет шапки и фона Telegram = фон страницы (src/theme.ts).
  initTelegram({ fullscreen: true, applyTheme: false });
  initTheme();

  // Стартовый маршрут до создания роутера:
  //  - Telegram кладёт параметры запуска в hash (#tgWebAppData=…) — это не наш путь, заменяем;
  //  - startapp=123 → сразу страница квартиры (только при открытии корня).
  const hash = window.location.hash;
  const launchHash = isTelegramLaunchHash(hash);
  const atRoot = launchHash || hash === '' || hash === '#' || hash === '#/';
  const startId = atRoot ? listingIdFromStart(getStartParam()) : null;
  const initialHash = startId ? `#/listing/${startId}` : launchHash ? '#/' : null;
  if (initialHash) window.history.replaceState(window.history.state, '', initialHash);
  if (isInTelegram()) document.documentElement.classList.add('in-telegram');

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5 * 60_000,
        retry: 1,
        refetchOnWindowFocus: false,
      },
    },
  });
  const repo = createRepo();
  const router = createAppRouter(queryClient, repo);

  const rootEl = document.getElementById('root');
  if (!rootEl) throw new Error('#root не найден');

  createRoot(rootEl).render(
    <StrictMode>
      <RepoContext value={repo}>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </RepoContext>
    </StrictMode>,
  );
}

void boot();
