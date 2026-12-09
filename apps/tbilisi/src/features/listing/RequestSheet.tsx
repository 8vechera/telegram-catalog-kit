import { getWebApp, haptic, isInTelegram, openTelegramLink } from '@catalog-kit/core';
import { BottomSheet } from '@catalog-kit/core/react';
import { CalendarDays, Clock } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useReference } from '../../app/queries';
import { useRepo } from '../../app/repo-context';
import { TelegramLogo, WhatsAppLogo } from '../../components/icons';
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from '../../components/ui';
import { districtName, type Listing } from '../../data/listing';
import { formatAmount, specsLine, toGel } from '../../format';
import { useLang } from '../../i18n/use-lang';
import { BOT_USERNAME, botListingUrl, LEAD_URL, leadMode } from './lead-env';
import {
  buildLeadPayload,
  defaultContact,
  localToday,
  sendLead,
  validateRequest,
  type ReplyVia,
  type RequestDraft,
  type RequestErrors,
  type SendResult,
} from './request';

interface RequestSheetProps {
  open: boolean;
  onClose: () => void;
  listing: Listing;
  /** Заявка ушла (или демо) — текст уведомления на странице квартиры. */
  onSent: (message: string) => void;
}

/**
 * Заявка на просмотр (макет A5): сводка квартиры, «Телефон или Telegram», комментарий (готовый текст), «Когда хотите
 * заехать · необязательно» — последним; имени нет (решено на ревью: имя даёт Telegram). Обе кнопки отправляют одну
 * заявку — риелтору в Telegram через функцию tbilisi-lead; кнопка говорит, где ему ответить. Вне Telegram — переход в
 * бота (режимы — lead-env.ts). Контакты риелтора в демо не подставляются.
 */
export function RequestSheet({ open, onClose, listing, onSent }: RequestSheetProps) {
  const { t } = useTranslation();
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t('request.title')}
      className="rounded-t-3xl! bg-sheet! dark:rounded-t-[18px]! lg:m-auto lg:max-w-md lg:rounded-3xl!"
    >
      {/* форма создаётся заново на каждое открытие: свежий текст комментария на текущем языке */}
      {open && <RequestForm listing={listing} onSent={onSent} onClose={onClose} />}
    </BottomSheet>
  );
}

const SEND_ERRORS = {
  rate: 'request.errorRate',
  auth: 'request.errorAuth',
  listing: 'request.errorListing',
  error: 'request.errorSend',
} as const satisfies Record<Exclude<SendResult, 'ok'>, string>;

function RequestForm({ listing, onSent, onClose }: Omit<RequestSheetProps, 'open'>) {
  const { t } = useTranslation();
  const { lang, locale } = useLang();
  const repo = useRepo();
  const { fx, index } = useReference();
  const ids = { contact: useId(), comment: useId(), moveIn: useId(), error: useId() };
  const contactRef = useRef<HTMLInputElement>(null);
  const district = districtName(listing.district, index, lang);
  const today = localToday();
  const [mode] = useState(() => leadMode(isInTelegram(), LEAD_URL, BOT_USERNAME));

  const [draft, setDraft] = useState<RequestDraft>(() => ({
    contact: defaultContact(),
    comment: t('request.commentDefault', { id: listing.id, address: listing.address[lang] }),
    moveIn: '',
  }));
  const [errors, setErrors] = useState<RequestErrors>({});
  // пустое поле даты: родная подсказка браузера — на языке системы («дд.мм.гггг» в английском интерфейсе),
  // поэтому прячем её и пишем свою, пока поле не в фокусе
  const [dateFocused, setDateFocused] = useState(false);
  const datePlaceholder = draft.moveIn === '' && !dateFocused;
  // после первой попытки форма проверяется на каждый ввод — тем мессенджером, что нажали
  const [tried, setTried] = useState<ReplyVia | null>(null);
  const [sending, setSending] = useState<ReplyVia | null>(null);
  const [sendError, setSendError] = useState<Exclude<SendResult, 'ok'> | null>(null);

  const set = (key: keyof RequestDraft, value: string) => {
    const next = { ...draft, [key]: value };
    setDraft(next);
    if (tried) setErrors(validateRequest(next, today, tried));
  };

  const submit = async (via: ReplyVia) => {
    if (sending) return;
    const found = validateRequest(draft, today, via);
    setTried(via);
    setErrors(found);
    setSendError(null);
    if (found.contact) {
      contactRef.current?.focus();
      return;
    }
    if (found.moveIn) return;
    if (mode !== 'send' || !LEAD_URL) {
      onClose();
      onSent(t('request.demoSent'));
      return;
    }
    setSending(via);
    const payload = buildLeadPayload(listing.id, draft, via, lang, getWebApp()?.initData ?? '');
    const result = await sendLead(LEAD_URL, payload);
    setSending(null);
    if (result === 'ok') {
      haptic.notification('success');
      onClose();
      onSent(t(via === 'whatsapp' ? 'request.sentWhatsApp' : 'request.sentTelegram'));
      return;
    }
    haptic.notification('error');
    setSendError(result);
  };

  const cover = listing.listing_photos[0];
  const gel = toGel(listing.price_usd, fx);
  const label = 'mb-1.5 block text-[13px] font-semibold text-hint';

  const summary = (
    <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-2.5 dark:rounded-xl">
      {cover ? (
        <img
          src={repo.photoUrl(cover.path, 400)}
          alt=""
          width={60}
          height={60}
          className="size-[60px] shrink-0 rounded-xl object-cover dark:rounded-lg"
        />
      ) : (
        <span className="size-[60px] shrink-0 rounded-xl bg-skeleton" />
      )}
      <div className="min-w-0 text-[13px] text-hint">
        <p className="truncate text-sm">
          <b className="text-base font-bold text-fg tabular-nums">
            {formatAmount(listing.price_usd, 'USD', locale)} {t('units.perMonth')}
          </b>
          {gel !== null && <span className="tabular-nums"> · ≈ {formatAmount(gel, 'GEL', locale)}</span>}
        </p>
        <p className="truncate">{specsLine(t, listing, locale)}</p>
        <p className="truncate">
          {district} · {t('detail.listingNo', { id: listing.id })}
        </p>
      </div>
    </div>
  );

  // вне Telegram: заявку принимает только Mini App (подпись Telegram) — ведём в бота, сразу на эту квартиру
  if (mode === 'telegram' && BOT_USERNAME) {
    const bot = BOT_USERNAME;
    return (
      <div className="pt-1 pb-4">
        {summary}
        <p className="mt-4 text-[15px] leading-snug text-fg">{t('request.inTelegram')}</p>
        <button
          type="button"
          onClick={() => {
            openTelegramLink(botListingUrl(bot, listing.id));
          }}
          className={`mt-4 flex h-[52px] w-full items-center justify-center gap-2 rounded-btn px-4 ${BUTTON_PRIMARY}`}
          data-testid="request-open-telegram"
        >
          <TelegramLogo />
          {t('request.openInTelegram')}
        </button>
      </div>
    );
  }

  const contactError = errors.contact === 'whatsapp' ? t('request.whatsAppPhone') : t('request.contactError');

  return (
    <form
      noValidate
      className="pt-1 pb-4"
      aria-busy={sending !== null}
      onSubmit={(e) => {
        e.preventDefault();
        void submit('telegram');
      }}
    >
      {summary}

      <div className="mt-3">
        <label htmlFor={ids.contact} className={label}>
          {t('request.contact')}
        </label>
        <input
          ref={contactRef}
          id={ids.contact}
          type="text"
          inputMode="text"
          autoComplete="tel"
          enterKeyHint="next"
          value={draft.contact}
          placeholder={t('request.contactPlaceholder')}
          aria-invalid={errors.contact ? true : undefined}
          aria-describedby={errors.contact ? ids.error : undefined}
          onChange={(e) => {
            set('contact', e.target.value);
          }}
          className="t-input h-12 w-full px-3.5 text-base placeholder:text-fg-3"
          data-testid="request-contact"
        />
        {errors.contact && (
          <p id={ids.error} role="alert" className="mt-1.5 text-[13px] text-danger">
            {contactError}
          </p>
        )}
      </div>

      <div className="mt-3">
        <label htmlFor={ids.comment} className={label}>
          {t('request.comment')}
        </label>
        <textarea
          id={ids.comment}
          rows={3}
          maxLength={1000}
          value={draft.comment}
          onChange={(e) => {
            set('comment', e.target.value);
          }}
          className="t-input block min-h-20 w-full resize-y px-3.5 py-3 text-base"
        />
      </div>

      <div className="mt-3">
        <label htmlFor={ids.moveIn} className={label}>
          {t('request.moveIn')} <span className="font-normal text-fg-3">· {t('request.optional')}</span>
        </label>
        <div className="t-input relative flex h-12 items-center px-3.5" aria-invalid={errors.moveIn ? true : undefined}>
          <input
            id={ids.moveIn}
            type="date"
            min={today}
            value={draft.moveIn}
            onChange={(e) => {
              set('moveIn', e.target.value);
            }}
            onFocus={() => {
              setDateFocused(true);
            }}
            onBlur={() => {
              setDateFocused(false);
            }}
            className={`h-full min-w-0 flex-1 bg-transparent text-base outline-none [&::-webkit-calendar-picker-indicator]:opacity-0 ${
              datePlaceholder ? 'text-transparent [&::-webkit-datetime-edit]:text-transparent' : ''
            }`}
          />
          {datePlaceholder && (
            <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-base text-fg-3" aria-hidden="true">
              {t('request.moveInPlaceholder')}
            </span>
          )}
          <CalendarDays size={20} className="pointer-events-none shrink-0 text-hint" aria-hidden="true" />
        </div>
      </div>

      <button
        type="submit"
        disabled={sending !== null}
        className={`mt-4 flex h-[52px] w-full items-center justify-center gap-2 rounded-btn px-4 disabled:opacity-60 ${BUTTON_PRIMARY}`}
        data-testid="request-telegram"
      >
        <TelegramLogo />
        {sending === 'telegram' ? t('request.sending') : t('request.sendTelegram')}
      </button>
      <button
        type="button"
        disabled={sending !== null}
        onClick={() => {
          void submit('whatsapp');
        }}
        className={`mt-2 flex h-[52px] w-full items-center justify-center gap-2 rounded-btn px-4 disabled:opacity-60 ${BUTTON_SECONDARY}`}
        data-testid="request-whatsapp"
      >
        <WhatsAppLogo className="text-wa" />
        {sending === 'whatsapp' ? t('request.sending') : t('request.sendWhatsApp')}
      </button>
      {sendError ? (
        <p role="alert" className="mt-3 text-center text-[13px] font-medium text-danger" data-testid="request-error">
          {t(SEND_ERRORS[sendError])}
        </p>
      ) : (
        <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-[13px] font-medium text-hint">
          <Clock size={16} className="shrink-0" aria-hidden="true" />
          {t('request.note')}
        </p>
      )}
      <p className="mt-1.5 text-balance text-center text-[12px] text-hint" data-testid="request-privacy">
        {t('request.privacy')}
      </p>
    </form>
  );
}
