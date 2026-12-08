/**
 * Уход заставки (сама заставка — в index.html, см. vite/splash.ts и splash.css).
 *
 * `hideSplash()` вызывают, когда первый экран готов (src/splash/first-screen.ts). Заставка дорисовывается
 * (не раньше 1,7 с от первого кадра), потом: круг расходится и гаснет, фон тает, а логотип «F⊙X — CARS —»
 * перелетает на место логотипа в шапке (если он виден) — и подменяется им. Без анимаций (prefers-reduced-motion)
 * — затухание.
 */
import { flightTransform } from './flight';

declare global {
  interface Window {
    /** performance.now() первого кадра заставки (ставит скрипт в index.html). */
    __fcSplashT0?: number;
  }
}

/** Сценарий заставки отыгран целиком (splash.css: колесо, буквы, подпись «CATALOG»). */
const MIN_VISIBLE_MS = 1700;
const MIN_VISIBLE_REDUCED_MS = 450;
const FLY_CLASS = 'fc-splash-fly';
/** Цвета букв логотипа, которые в шапке зависят от темы (styles/app.css, `.fc-logo`). */
const LOGO_COLOR_VARS = ['--fcl-c1', '--fcl-c2', '--fcl-c3', '--fcl-c4', '--fcl-cars'] as const;

let leaving = false;

export function hideSplash(): void {
  const root = document.getElementById('fc-splash');
  if (!root || leaving) return;
  leaving = true;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const shownAt = window.__fcSplashT0 ?? 0;
  const wait = Math.max(0, shownAt + (reduce ? MIN_VISIBLE_REDUCED_MS : MIN_VISIBLE_MS) - performance.now());
  setTimeout(() => {
    void leave(root, reduce);
  }, wait);
}

async function leave(root: HTMLElement, reduce: boolean): Promise<void> {
  root.style.pointerEvents = 'none'; // уже можно листать и нажимать
  const logo = root.querySelector<SVGSVGElement>('.fcs-logo');
  const target = reduce || !logo ? null : headerLogo();
  const html = document.documentElement;
  const running: Animation[] = [];
  const play = (el: Element | null | undefined, frames: Keyframe[], options: KeyframeAnimationOptions) => {
    if (el) running.push(el.animate(frames, { fill: 'forwards', ...options }));
  };

  play(root.querySelector('.fcs-bg'), [{ opacity: 1 }, { opacity: 0 }], {
    duration: reduce ? 250 : 460,
    delay: reduce ? 0 : 160,
    easing: 'ease-out',
  });
  play(
    root.querySelector('.fcs-ring'),
    reduce
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [
          { opacity: 1, transform: 'scale(1)' },
          { opacity: 0, transform: 'scale(1.2)' },
        ],
    { duration: reduce ? 200 : 460, easing: 'cubic-bezier(.4,0,.9,.6)' },
  );
  play(root.querySelector('.fcs-sub'), [{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out' });

  if (logo && target) {
    const f = flightTransform(logo.getBoundingClientRect(), target.getBoundingClientRect());
    html.classList.add(FLY_CLASS);
    play(logo, [{ transform: 'none' }, { transform: `translate(${String(f.tx)}px, ${String(f.ty)}px) scale(${String(f.scale)})` }], {
      duration: 640,
      easing: 'cubic-bezier(.6,0,.2,1)',
    });
    // колесо по пути делает оборот
    play(logo.querySelector('.fcl-spin'), [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], {
      duration: 640,
      easing: 'cubic-bezier(.5,0,.3,1)',
    });
    // буквы — из «светлого хрома» заставки в цвета шапки (в светлой теме — тёмные), вместе с угасанием фона:
    // иначе на излёте белые буквы теряются на светлой шапке. Свойства зарегистрированы (@property в
    // splash.css) — цвет перетекает плавно; где @property нет — меняется на середине пути.
    const from: Keyframe = {};
    const to: Keyframe = {};
    const fromStyle = getComputedStyle(logo);
    const toStyle = getComputedStyle(target);
    for (const v of LOGO_COLOR_VARS) {
      from[v] = fromStyle.getPropertyValue(v).trim() || null;
      to[v] = toStyle.getPropertyValue(v).trim() || null;
    }
    if (LOGO_COLOR_VARS.every((v) => from[v] && to[v])) {
      play(logo, [from, to], { duration: 460, delay: 140, easing: 'ease-in-out' });
    }
  } else {
    play(logo, [{ opacity: 1 }, { opacity: 0 }], { duration: reduce ? 200 : 300, easing: 'ease-out' });
  }

  await Promise.all(running.map((a) => a.finished.catch(() => undefined)));
  html.classList.remove(FLY_CLASS);
  root.remove();
}

/** Логотип в шапке (BrandLink → FoxLogo, `data-brand-logo`), если он на экране; иначе null. */
function headerLogo(): SVGSVGElement | null {
  const el = document.querySelector<SVGSVGElement>('svg[data-brand-logo]');
  if (!el) return null;
  const box = el.getBoundingClientRect();
  if (box.width === 0 || box.bottom <= 0 || box.top >= window.innerHeight) return null;
  return el;
}
