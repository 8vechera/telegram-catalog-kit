import { useTranslation } from 'react-i18next';
import { auctionStatus, formatShortDate } from '../format';

/**
 * Плашки лота — все одного нейтрального цвета (решено на ревью 02.12: без цветных SALVAGE / «Auction today»,
 * как «ORIGINAL»). Прошедший аукцион — тем же фоном, текст бледнее.
 */
const BADGE =
  'inline-flex h-6 max-w-full items-center rounded-md bg-neutral-bg px-1.5 text-[12px] leading-none font-semibold text-neutral-text';

/** Тип документа: SALVAGE, CLEAR, ORIGINAL… */
export function TitleBadge({ titleType }: { titleType: string | null }) {
  if (!titleType) return null;
  return <span className={`${BADGE} truncate tracking-wide uppercase`}>{titleType}</span>;
}

/** «Auction Dec 3» / «Auction today» / «Auction ended»; `label` — свой текст. */
export function AuctionBadge({ date, label }: { date: string | null; label?: string }) {
  const { t } = useTranslation();
  if (!date) return null;
  const status = auctionStatus(date);
  if (status === 'passed') {
    return <span className={`${BADGE} font-medium text-hint`}>{label ?? t('card.auctionPassed')}</span>;
  }
  const text =
    label ?? (status === 'today' ? t('card.auctionToday') : t('card.auctionOn', { date: formatShortDate(date) }));
  return <span className={BADGE}>{text}</span>;
}

/** «Run&Drive» — машина на ходу (той же нейтральной плашкой). */
export function RunsBadge({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  return <span className={`${BADGE} ${className}`}>{t('card.runs')}</span>;
}
