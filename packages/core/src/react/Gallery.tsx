import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { lockVerticalSwipes } from '../tg';
import { useDisableVerticalSwipes, useTelegramBackButton } from './hooks';
import { useCoreT } from './i18n';
import { ChevronLeftIcon, ChevronRightIcon, XIcon } from './icons';

export interface GalleryImage {
  /** Крупный кадр (карусель и лайтбокс). */
  src: string;
  /** Миниатюра для полосы превью (по умолчанию src). */
  thumbSrc?: string;
  alt: string;
  width: number;
  height: number;
}

export interface GalleryProps {
  images: readonly GalleryImage[];
  /** Подпись региона для скринридера: «Фотографии: 2021 TOYOTA CAMRY». */
  label: string;
  /** CSS aspect-ratio кадра (по умолчанию 4 / 3). */
  aspectRatio?: string;
  /** Поверх кадра слева снизу (кнопка «Видео», бейджи). */
  overlay?: ReactNode;
  /** Что показать, если фото нет. */
  empty?: ReactNode;
  /** Миниатюры под кадром (по умолчанию только на широком экране). */
  thumbsClassName?: string;
  className?: string;
  /** Лайтбокс открылся/закрылся (приложение прячет MainButton Telegram на это время). */
  onLightboxChange?: (open: boolean) => void;
}

/** Больше — точки не рисуем, хватает счётчика. */
const MAX_DOTS = 20;
/** Свайп вниз длиннее этого (px) закрывает лайтбокс. */
const CLOSE_DISTANCE = 110;

/** Сдвиг трека лайтбокса при свайпе вниз + затемнение фона по расстоянию. 0 — сброс. */
function applyDragOffset(
  track: HTMLElement | null,
  dialog: HTMLElement | null,
  dy: number,
  animate: boolean,
): void {
  if (!track || !dialog) return;
  track.style.transition = animate ? 'transform 180ms ease-out' : '';
  track.style.transform = dy === 0 ? '' : `translateY(${String(dy)}px)`;
  dialog.style.backgroundColor = dy === 0 ? '' : `rgb(0 0 0 / ${String(Math.max(0.35, 1 - Math.abs(dy) / 500))})`;
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function scrollToIndex(el: HTMLElement | null, i: number, smooth: boolean): void {
  if (!el) return;
  el.scrollTo({ left: i * el.clientWidth, behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'instant' });
}

/** Индекс кадра по горизонтальной прокрутке трека (scroll-snap). `active` — трек смонтирован. */
function useScrollIndex(
  trackRef: RefObject<HTMLElement | null>,
  count: number,
  onChange: (i: number) => void,
  active = true,
): void {
  const cb = useRef(onChange);
  useEffect(() => {
    cb.current = onChange;
  });
  useEffect(() => {
    const el = trackRef.current;
    if (!active || !el) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const w = el.clientWidth;
        if (w === 0) return;
        cb.current(Math.min(count - 1, Math.max(0, Math.round(el.scrollLeft / w))));
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
    };
  }, [trackRef, count, active]);
}

/**
 * Индекс кадра + программная прокрутка к кадру. Пока трек плавно едет к цели (стрелка, клавиша),
 * промежуточные индексы не сообщаем — иначе счётчик мигает «2 → 1 → 2», а закрытие лайтбокса в этот
 * момент вернуло бы старый кадр. Ожидание цели снимается по прибытии, касанию/колесу или через 1,2 с.
 */
function useCarousel(
  trackRef: RefObject<HTMLElement | null>,
  count: number,
  onIndex: (i: number) => void,
  active = true,
) {
  const pending = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  useScrollIndex(
    trackRef,
    count,
    (i) => {
      const target = pending.current;
      if (target !== null && i !== target) return;
      pending.current = null;
      onIndex(i);
    },
    active,
  );
  return {
    scrollTo: (i: number, smooth: boolean): void => {
      clearTimeout(timer.current);
      pending.current = smooth ? i : null;
      if (smooth) {
        timer.current = setTimeout(() => {
          pending.current = null;
        }, 1200);
      }
      scrollToIndex(trackRef.current, i, smooth);
    },
    /** Пользователь взялся за карусель сам — цель больше не ждём. */
    release: (): void => {
      pending.current = null;
    },
  };
}

/**
 * Пока палец на карусели — вертикальный свайп Telegram выключен (горизонтальный жест с небольшим
 * уводом вниз иначе сворачивает Mini App). После отпускания — включаем обратно с задержкой на инерцию.
 */
function useSwipeGuard() {
  const release = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      release.current?.();
      release.current = null;
    },
    [],
  );
  return {
    onTouchStart: () => {
      clearTimeout(timer.current);
      release.current ??= lockVerticalSwipes();
    },
    onTouchEnd: () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        release.current?.();
        release.current = null;
      }, 350);
    },
  };
}

const NAV_BTN =
  'absolute top-1/2 z-10 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white transition-opacity hover:bg-black/70 disabled:pointer-events-none disabled:opacity-0 pointer-coarse:hidden';

/**
 * Карусель фото (scroll-snap, свайп пальцем) + счётчик «3 / 12», точки на телефоне, миниатюры на
 * десктопе, стрелки для мыши/клавиатуры. Тап по кадру — полноэкранный лайтбокс.
 * Первый кадр грузится сразу с высоким приоритетом (LCP), остальные — лениво.
 */
export function Gallery({
  images,
  label,
  aspectRatio = '4 / 3',
  overlay,
  empty,
  thumbsClassName = 'hidden lg:grid',
  className = '',
  onLightboxChange,
}: GalleryProps) {
  const t = useCoreT();
  const trackRef = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  /** Кадр, на который вернуть карусель после закрытия лайтбокса. */
  const returnTo = useRef<number | null>(null);
  const count = images.length;
  /* Какие кадры уже в DOM: сначала только первый (LCP, без конкурентов за канал); после его загрузки
     или первого касания — соседи, дальше — по мере листания (±1 от текущего). */
  const [mounted, setMounted] = useState<ReadonlySet<number>>(() => new Set([0]));
  const mountAround = (i: number) => {
    setMounted((prev) => {
      const want = [i - 1, i, i + 1].filter((k) => k >= 0 && k < count && !prev.has(k));
      if (want.length === 0) return prev;
      const next = new Set(prev);
      for (const k of want) next.add(k);
      return next;
    });
  };
  const guard = useSwipeGuard();

  const carousel = useCarousel(trackRef, count, (i) => {
    setIndex(i);
    mountAround(i);
  });

  const goTo = (i: number, smooth = true) => {
    const next = Math.min(count - 1, Math.max(0, i));
    mountAround(next);
    carousel.scrollTo(next, smooth);
    setIndex(next);
  };

  const openAt = (i: number) => {
    setLightboxIndex(i);
    setLightboxOpen(true);
    onLightboxChange?.(true);
  };

  const closeLightbox = () => {
    returnTo.current = lightboxIndex;
    setLightboxOpen(false);
    onLightboxChange?.(false);
  };

  /* Событие close у <dialog> приходит уже после того, как браузер вернул фокус на кнопку кадра,
     с которого открывали (и прокрутил к ней карусель). Тогда ставим карусель на кадр, который
     смотрели в лайтбоксе, и фокус — на него же, без прокрутки. */
  const onLightboxClosed = () => {
    const i = returnTo.current;
    if (i === null) return;
    returnTo.current = null;
    const track = trackRef.current;
    carousel.scrollTo(i, false);
    track?.querySelectorAll<HTMLButtonElement>('button')[i]?.focus({ preventScroll: true });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = index + (e.key === 'ArrowRight' ? 1 : -1);
      goTo(next);
      // роуминг-фокус: фокус переезжает на видимый кадр
      trackRef.current?.querySelectorAll<HTMLButtonElement>('button')[Math.min(count - 1, Math.max(0, next))]?.focus({
        preventScroll: true,
      });
    }
  };

  if (count === 0) {
    return (
      <div className={`relative overflow-hidden bg-skeleton ${className}`} style={{ aspectRatio }}>
        {empty}
      </div>
    );
  }

  return (
    <section aria-label={label} className={className}>
      <div className="group relative overflow-hidden bg-skeleton lg:rounded-[var(--radius-card)]" style={{ aspectRatio }}>
        <ul
          ref={trackRef}
          className="flex size-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          onTouchStart={() => {
            guard.onTouchStart();
            carousel.release();
            mountAround(index);
          }}
          onPointerEnter={() => {
            mountAround(index);
          }}
          onWheel={carousel.release}
          onTouchEnd={guard.onTouchEnd}
          onTouchCancel={guard.onTouchEnd}
          onKeyDown={onKeyDown}
          data-testid="gallery-track"
        >
          {images.map((img, i) => (
            <li key={img.src} className="size-full shrink-0 snap-center snap-always">
              <button
                type="button"
                tabIndex={i === index ? 0 : -1}
                aria-label={t('core.openPhoto', { n: i + 1, total: count })}
                onClick={() => {
                  openAt(i);
                }}
                className="block size-full cursor-zoom-in focus-visible:outline-offset-[-3px]"
              >
                {mounted.has(i) && (
                  <img
                    src={img.src}
                    alt={img.alt}
                    width={img.width}
                    height={img.height}
                    loading={i === 0 ? 'eager' : 'lazy'}
                    fetchPriority={i === 0 ? 'high' : 'auto'}
                    decoding={i === 0 ? 'auto' : 'async'}
                    draggable={false}
                    onLoad={
                      i === 0
                        ? () => {
                            mountAround(0);
                          }
                        : undefined
                    }
                    className="size-full object-cover select-none"
                  />
                )}
              </button>
            </li>
          ))}
        </ul>

        {count > 1 && (
          <>
            <button
              type="button"
              onClick={() => {
                goTo(index - 1);
              }}
              disabled={index === 0}
              aria-label={t('core.prevPhoto')}
              className={`${NAV_BTN} left-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100`}
            >
              <ChevronLeftIcon size={22} />
            </button>
            <button
              type="button"
              onClick={() => {
                goTo(index + 1);
              }}
              disabled={index === count - 1}
              aria-label={t('core.nextPhoto')}
              className={`${NAV_BTN} right-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100`}
            >
              <ChevronRightIcon size={22} />
            </button>
          </>
        )}

        {overlay && (
          <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex gap-2 *:pointer-events-auto">{overlay}</div>
        )}

        {count > 1 && (
          <p
            className="pointer-events-none absolute right-3 bottom-3 z-10 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white tabular-nums"
            data-testid="gallery-counter"
          >
            <span aria-hidden="true">
              {index + 1} / {count}
            </span>
            <span className="sr-only" aria-live="polite">
              {t('core.photoOf', { n: index + 1, total: count })}
            </span>
          </p>
        )}

        {count > 1 && count <= MAX_DOTS && (
          <div
            className="pointer-events-none absolute inset-x-0 bottom-1.5 flex justify-center gap-1 lg:hidden"
            aria-hidden="true"
          >
            {images.map((img, i) => (
              <span
                key={img.src}
                className={`size-1.5 rounded-full transition-colors ${i === index ? 'bg-white' : 'bg-white/45'}`}
              />
            ))}
          </div>
        )}
      </div>

      {count > 1 && (
        <ul className={`mt-2 grid-cols-6 gap-2 ${thumbsClassName}`}>
          {images.map((img, i) => (
            <li key={img.src}>
              <button
                type="button"
                onClick={() => {
                  goTo(i);
                }}
                aria-label={t('core.showPhoto', { n: i + 1 })}
                aria-current={i === index ? 'true' : undefined}
                className={`block aspect-[4/3] w-full overflow-hidden rounded-lg bg-skeleton ring-2 ring-offset-0 transition ${
                  i === index ? 'ring-fg' : 'opacity-75 ring-transparent hover:opacity-100'
                }`}
              >
                <img
                  src={img.thumbSrc ?? img.src}
                  alt=""
                  width={img.width}
                  height={img.height}
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  className="size-full object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Lightbox
        images={images}
        open={lightboxOpen}
        index={lightboxIndex}
        onIndexChange={setLightboxIndex}
        onClose={closeLightbox}
        onClosed={onLightboxClosed}
        label={label}
      />
    </section>
  );
}

export interface LightboxProps {
  images: readonly GalleryImage[];
  open: boolean;
  /** Кадр, с которого открыть (и текущий — обновляется через onIndexChange). */
  index: number;
  onIndexChange: (i: number) => void;
  /** Запрос закрыть (крестик, Esc, свайп вниз, BackButton) — родитель ставит open = false. */
  onClose: () => void;
  /** Диалог закрыт и браузер вернул фокус (нативное событие close). */
  onClosed?: () => void;
  label: string;
}

/**
 * Полноэкранный просмотр на <dialog>: свайп влево/вправо — кадры, свайп вниз / крестик / Esc /
 * BackButton Telegram — закрыть. Пока открыт — вертикальный свайп Telegram выключен, страница
 * под ним не прокручивается.
 */
export function Lightbox({ images, open, index, onIndexChange, onClose, onClosed, label }: LightboxProps) {
  const t = useCoreT();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const trackRef = useRef<HTMLUListElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; t: number; vertical: boolean } | null>(null);
  const count = images.length;

  useTelegramBackButton(open ? onClose : null);
  useDisableVerticalSwipes(open);
  const carousel = useCarousel(
    trackRef,
    count,
    (i) => {
      if (i !== index) onIndexChange(i);
    },
    open,
  );

  // открыть/закрыть <dialog> и встать на нужный кадр без анимации
  const startIndex = useRef(index);
  useEffect(() => {
    startIndex.current = index;
  });
  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      drag.current = null;
      applyDragOffset(trackRef.current, d, 0, false);
      scrollToIndex(trackRef.current, startIndex.current, false);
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

  const setDragOffset = (dy: number, animate: boolean) => {
    applyDragOffset(trackRef.current, dialogRef.current, dy, animate);
  };

  const resetDrag = () => {
    drag.current = null;
    setDragOffset(0, false);
  };

  const goTo = (i: number) => {
    const next = Math.min(count - 1, Math.max(0, i));
    carousel.scrollTo(next, true);
    onIndexChange(next);
  };

  /* Свайп вниз: трек с touch-action: pan-x — горизонталь листает браузер (придёт pointercancel),
     вертикаль браузер не трогает, и её ведём сами. */
  const onPointerDown = (e: ReactPointerEvent) => {
    carousel.release();
    if (e.pointerType !== 'touch' || !e.isPrimary) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, vertical: false };
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (d?.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.vertical) {
      if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx) * 1.2) d.vertical = true;
      else if (Math.abs(dx) > 8) {
        drag.current = null; // горизонтальный жест — листание
        return;
      } else return;
    }
    setDragOffset(dy > 0 ? dy : dy * 0.25, false);
  };
  const onPointerUp = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (d?.id !== e.pointerId) return;
    drag.current = null;
    if (!d.vertical) return;
    const dy = e.clientY - d.y;
    const velocity = dy / Math.max(1, e.timeStamp - d.t);
    if (dy > CLOSE_DISTANCE || (dy > 40 && velocity > 0.6)) {
      setDragOffset(0, false);
      onClose();
    } else {
      setDragOffset(0, true);
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goTo(index + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goTo(index - 1);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        onClosed?.();
      }}
      onKeyDown={onKeyDown}
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-black p-0 text-white backdrop:bg-black"
      data-testid="lightbox"
    >
      {open && (
        <>
          <ul
            ref={trackRef}
            className="flex size-full touch-pan-x touch-pinch-zoom snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={resetDrag}
            onWheel={carousel.release}
          >
            {images.map((img, i) => (
              <li key={img.src} className="flex size-full shrink-0 snap-center snap-always items-center justify-center">
                <img
                  src={img.src}
                  alt={img.alt}
                  width={img.width}
                  height={img.height}
                  loading={Math.abs(i - index) <= 1 ? 'eager' : 'lazy'}
                  decoding="async"
                  draggable={false}
                  className="max-h-full max-w-full object-contain select-none"
                />
              </li>
            ))}
          </ul>

          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-2 bg-gradient-to-b from-black/60 to-transparent px-3 pt-[max(0.5rem,calc(var(--safe-top)+var(--tg-controls)))] pb-6">
            <p className="text-sm font-medium tabular-nums" data-testid="lightbox-counter">
              <span aria-hidden="true">
                {index + 1} / {count}
              </span>
              <span className="sr-only" aria-live="polite">
                {t('core.photoOf', { n: index + 1, total: count })}
              </span>
            </p>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('core.close')}
              className="pointer-events-auto inline-flex size-11 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
            >
              <XIcon size={22} />
            </button>
          </div>

          {count > 1 && (
            <>
              <button
                type="button"
                onClick={() => {
                  goTo(index - 1);
                }}
                disabled={index === 0}
                aria-label={t('core.prevPhoto')}
                className={`${NAV_BTN} left-3`}
              >
                <ChevronLeftIcon size={24} />
              </button>
              <button
                type="button"
                onClick={() => {
                  goTo(index + 1);
                }}
                disabled={index === count - 1}
                aria-label={t('core.nextPhoto')}
                className={`${NAV_BTN} right-3`}
              >
                <ChevronRightIcon size={24} />
              </button>
            </>
          )}
        </>
      )}
    </dialog>
  );
}
