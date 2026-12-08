import { useEffect, useRef, useState } from 'react';

/**
 * Короткое уведомление внизу экрана («Ссылка скопирована»). Озвучивается скринридером.
 * `node` — положить в разметку страницы один раз; `show(text)` — показать на `durationMs`.
 */
export function useToast(durationMs = 2200) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  const show = (text: string) => {
    clearTimeout(timer.current);
    setMessage(text);
    timer.current = setTimeout(() => {
      setMessage(null);
    }, durationMs);
  };
  const node = (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+var(--safe-bottom))] z-50 flex justify-center px-4 lg:bottom-8"
    >
      {message && (
        <p className="rounded-full bg-fg px-4 py-2 text-sm font-medium text-page shadow-lg animate-[sheet-in_160ms_ease-out]">
          {message}
        </p>
      )}
    </div>
  );
  return { show, node };
}
