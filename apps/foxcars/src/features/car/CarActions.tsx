import { buildShareUrl, copyText, openTelegramLink } from '@catalog-kit/core';
import { useInTelegram } from '@catalog-kit/core/react';
import { MessageCircle, Send, Share2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BUTTON_PRIMARY } from '../../components/ui';
import type { Car } from '../../data/schema';
import { carPageUrl, shareText } from './lead';

const SECONDARY =
  'inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-field px-4 text-[15px] font-semibold ring-1 ring-line ring-inset hover:bg-field-strong';

/**
 * «Поделиться» и «Пост в Telegram», под ними — главная кнопка «Связаться с менеджером» (открывает
 * лист заявки; решено на ревью 01.12 — вместо MainButton / липкой панели «Хочу эту машину»).
 * Поделиться: в Telegram — t.me/share/url (выбор чата), в браузере — Web Share API, где его нет —
 * копируем ссылку. P3: ссылка станет deep link t.me/<bot>/<app>?startapp=car_<post_id>.
 */
export function CarActions({
  car,
  onToast,
  onContact,
}: {
  car: Car;
  onToast: (text: string) => void;
  onContact: () => void;
}) {
  const { t } = useTranslation();
  const inTelegram = useInTelegram();
  const isTelegramPost = /^https:\/\/t\.me\//.test(car.source.url);

  const share = async () => {
    const url = carPageUrl(window.location.href, car.id);
    const text = shareText(car);
    if (inTelegram) {
      openTelegramLink(buildShareUrl(url, text));
      return;
    }
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: text, text, url });
        return;
      } catch (err) {
        // пользователь закрыл окно — ничего не делаем; иная ошибка — копируем ссылку
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    const ok = await copyText(url);
    onToast(ok ? t('car.linkCopied') : t('car.copyFailed'));
  };

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
      <button
        type="button"
        onClick={() => {
          void share();
        }}
        className={SECONDARY}
      >
        <Share2 size={18} aria-hidden="true" />
        {t('car.share')}
      </button>
      {isTelegramPost && (
        <button
          type="button"
          onClick={() => {
            openTelegramLink(car.source.url);
          }}
          className={SECONDARY}
        >
          <Send size={18} aria-hidden="true" />
          {t('car.openPost')}
        </button>
      )}
      </div>
      <button
        type="button"
        onClick={onContact}
        className={`inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl px-5 text-[17px] ${BUTTON_PRIMARY}`}
      >
        <MessageCircle size={20} aria-hidden="true" />
        {t('car.contactManager')}
      </button>
    </div>
  );
}
