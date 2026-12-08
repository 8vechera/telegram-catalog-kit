/**
 * «Первый экран готов» — когда убирать заставку: лоты загружены (или загрузка упала — тогда пусть пользователь
 * увидит ошибку), маршрут отрисован (страница машины — отдельный чанк), запросы первого экрана отработали,
 * фото в кадре догрузились (не дольше 0,8 с). Целиком — не дольше `timeoutMs`: заставка не должна зависнуть.
 */
import type { QueryClient } from '@tanstack/react-query';
import type { AnyRouter } from '@tanstack/react-router';
import type { CarsRepository } from '../data/repo';

const delay = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

const frames = (n: number) =>
  new Promise<void>((resolve) => {
    const step = (left: number) => {
      if (left === 0) resolve();
      else requestAnimationFrame(() => {
        step(left - 1);
      });
    };
    step(n);
  });

function routerIdle(router: AnyRouter): Promise<void> {
  return new Promise((resolve) => {
    if (router.state.status === 'idle') {
      resolve();
      return;
    }
    const unsubscribe = router.subscribe('onResolved', () => {
      unsubscribe();
      resolve();
    });
  });
}

function queriesIdle(queryClient: QueryClient): Promise<void> {
  return new Promise((resolve) => {
    if (queryClient.isFetching() === 0) {
      resolve();
      return;
    }
    const unsubscribe = queryClient.getQueryCache().subscribe(() => {
      if (queryClient.isFetching() === 0) {
        unsubscribe();
        resolve();
      }
    });
  });
}

async function imagesInView(capMs: number): Promise<void> {
  const pending = [...document.querySelectorAll<HTMLImageElement>('main img')].filter((img) => {
    if (img.complete) return false;
    const r = img.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight;
  });
  if (pending.length === 0) return;
  const loaded = pending.map(
    (img) =>
      new Promise<void>((resolve) => {
        img.addEventListener('load', () => { resolve(); }, { once: true });
        img.addEventListener('error', () => { resolve(); }, { once: true });
      }),
  );
  await Promise.race([Promise.all(loaded), delay(capMs)]);
}

export async function firstScreenReady(
  repo: CarsRepository,
  queryClient: QueryClient,
  router: AnyRouter,
  timeoutMs = 8000,
): Promise<void> {
  const ready = (async () => {
    await repo.info().catch(() => undefined);
    await frames(2);
    await routerIdle(router);
    await queriesIdle(queryClient);
    await frames(2);
    await imagesInView(800);
  })();
  await Promise.race([ready, delay(timeoutMs)]);
}
