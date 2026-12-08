import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { backButton, isInTelegram, lockVerticalSwipes, mainButton, type TgMainButtonParams } from '../tg';

/** Совпадает ли media query (обновляется при изменении окна). */
export function useMediaQuery(query: string, serverValue = false): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined;
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onChange);
      return () => {
        mql.removeEventListener('change', onChange);
      };
    },
    () =>
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia(query).matches
        : serverValue,
    () => serverValue,
  );
}

/** Внутри Telegram ли мы (не меняется за время жизни страницы). */
export function useInTelegram(): boolean {
  return isInTelegram();
}

/* ------------------------------------------------------------------------------------------------
 * BackButton: стек обработчиков. Telegram вызывает ВСЕ подписчики backButtonClicked, поэтому
 * подписка одна, а срабатывает только верхний обработчик (лайтбокс поверх страницы машины
 * закрывается сам и не уводит страницу «назад»).
 * --------------------------------------------------------------------------------------------- */

interface BackEntry {
  current: (() => void) | null;
}

const backStack: BackEntry[] = [];
let backUnsubscribe: (() => void) | null = null;

function syncBackButton(): void {
  if (backStack.length > 0 && !backUnsubscribe) {
    backButton.show();
    backUnsubscribe = backButton.onClick(() => {
      backStack.at(-1)?.current?.();
    });
  } else if (backStack.length === 0 && backUnsubscribe) {
    backUnsubscribe();
    backUnsubscribe = null;
    backButton.hide();
  }
}

/**
 * Нативная кнопка «Назад» Telegram: пока handler задан — кнопка видна и вызывает его;
 * handler = null — кнопка скрыта. Вне Telegram — ничего. Срабатывает только последний включённый
 * обработчик (лист/лайтбокс поверх страницы перехватывает кнопку, после закрытия — возвращает).
 */
export function useTelegramBackButton(handler: (() => void) | null): void {
  const ref = useRef<BackEntry>({ current: handler });
  useEffect(() => {
    ref.current.current = handler;
  });
  const enabled = handler !== null;
  useEffect(() => {
    if (!enabled) return;
    const entry = ref.current;
    backStack.push(entry);
    syncBackButton();
    return () => {
      const i = backStack.lastIndexOf(entry);
      if (i !== -1) backStack.splice(i, 1);
      syncBackButton();
    };
  }, [enabled]);
}

/** Выключить вертикальный свайп Telegram, пока active (галерея, лист, лайтбокс). Замки считаются. */
export function useDisableVerticalSwipes(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    return lockVerticalSwipes();
  }, [active]);
}

export interface TelegramMainButtonOptions {
  text: string;
  onClick: () => void;
  /** #RRGGBB; не задан — цвет кнопки из темы Telegram (button_color). */
  color?: string;
  textColor?: string;
  active?: boolean;
  shine?: boolean;
}

/**
 * Нативная MainButton Telegram: options задан — кнопка видна; null — скрыта. Вне Telegram — ничего
 * (приложение рисует свою кнопку в вёрстке).
 */
export function useTelegramMainButton(options: TelegramMainButtonOptions | null): void {
  const onClickRef = useRef(options?.onClick);
  useEffect(() => {
    onClickRef.current = options?.onClick;
  });
  const enabled = options !== null;
  const text = options?.text ?? '';
  const color = options?.color;
  const textColor = options?.textColor;
  const active = options?.active ?? true;
  const shine = options?.shine ?? false;

  useEffect(() => {
    if (!enabled) return;
    const off = mainButton.onClick(() => {
      onClickRef.current?.();
    });
    return () => {
      off();
      mainButton.hide();
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const params: TgMainButtonParams = { text, is_active: active, is_visible: true, has_shine_effect: shine };
    if (color) params.color = color;
    if (textColor) params.text_color = textColor;
    mainButton.setParams(params);
  }, [enabled, text, color, textColor, active, shine]);
}

/**
 * Элемент подошёл к экрану ближе чем на rootMargin (один раз и навсегда). Для картинок ниже первого
 * экрана: нативный loading="lazy" в Chromium начинает грузить за 1250–2500 px — на телефоне это
 * десяток карточек, которые отнимают канал у первой (LCP) картинки. enabled = false → сразу true.
 */
export function useNearViewport(
  ref: RefObject<Element | null>,
  enabled = true,
  rootMargin = '300px 0px',
): boolean {
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (!enabled || near || !el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin },
    );
    io.observe(el);
    return () => {
      io.disconnect();
    };
  }, [ref, enabled, near, rootMargin]);
  return near || !enabled;
}

/** Значение с задержкой (поиск по мере ввода). */
export function useDebouncedCallback<A extends unknown[]>(fn: (...args: A) => void, delayMs: number) {
  const fnRef = useRef(fn);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    fnRef.current = fn;
  });
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const run = (...args: A) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      fnRef.current(...args);
    }, delayMs);
  };
  const flush = (...args: A) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    fnRef.current(...args);
  };
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  return { run, flush, cancel };
}
