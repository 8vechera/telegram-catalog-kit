import './styles/app.css';
import './i18n';
import {
  getStartParam,
  initTelegram,
  isInTelegram,
  isTelegramLaunchHash,
  parseStartParam,
} from '@catalog-kit/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RepoContext } from './app/repo-context';
import { createAppRouter } from './app/router';
import { createRepo } from './data/repo';
import { firstScreenReady } from './splash/first-screen';
import { hideSplash } from './splash/splash';

/* Запуск — в async-функции (без top-level await во входном модуле): ждём SDK Telegram, потом рендер. */
async function boot(): Promise<void> {
  // SDK Telegram подгружается из index.html только внутри Telegram — дождаться его (в браузере промиса нет).
  await (window as Window & { __tgSdk?: Promise<unknown> }).__tgSdk;

  // Telegram: ready/expand, на телефоне — во весь экран (решено на ревью 02.12; в @BotFather не нужно),
  // цвета шапки = цвета темы, themeParams → CSS-переменные.
  initTelegram({ headerColor: 'bg_color', backgroundColor: 'secondary_bg_color', fullscreen: true });

  // Стартовый маршрут до создания роутера:
  //  - Telegram кладёт параметры запуска в hash (#tgWebAppData=…) — это не наш путь, заменяем;
  //  - t.me/<bot>/<app>?startapp=car_29928 → сразу страница машины (только при открытии корня).
  const hash = window.location.hash;
  const launchHash = isTelegramLaunchHash(hash);
  const atRoot = launchHash || hash === '' || hash === '#' || hash === '#/';
  const start = parseStartParam(getStartParam());
  let initialHash: string | null = launchHash ? '#/' : null;
  if (atRoot && start?.kind === 'car' && /^\d+$/.test(start.value)) initialHash = `#/car/fc-${start.value}`;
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

  // заставка (index.html) уходит, когда первый экран готов: лоты пришли, страница отрисована
  await firstScreenReady(repo, queryClient, router);
  hideSplash();
}

boot().catch((error: unknown) => {
  hideSplash(); // запуск упал — не держать заставку поверх ошибки
  throw error;
});
