import { buildDirectMessageUrl, copyText, openTelegramLink } from '@catalog-kit/core';
import { BottomSheet } from '@catalog-kit/core/react';
import { Info, Send } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BUTTON_PRIMARY } from '../../components/ui';
import type { Car } from '../../data/schema';
import { buildLeadMessage, managerUsername } from './lead';

interface LeadSheetProps {
  car: Car;
  heading: string;
  open: boolean;
  onClose: () => void;
  pageUrl: string;
}

/**
 * Заявка — P1 (демо): ничего не отправляем, объясняем и даём «Написать менеджеру» с готовым
 * текстом. Ник менеджера — VITE_MANAGER_USERNAME; не задан — кнопки нет.
 * P3: здесь будет форма → Edge Function → сообщение менеджеру ботом.
 */
export function LeadSheet({ car, heading, open, onClose, pageUrl }: LeadSheetProps) {
  const { t } = useTranslation();
  const manager = managerUsername();
  const message = buildLeadMessage(car, pageUrl, t);

  const writeManager = () => {
    if (!manager) return;
    // черновик в буфер — если клиент Telegram не подставит текст, его можно вставить вручную
    void copyText(message);
    openTelegramLink(buildDirectMessageUrl(manager, message));
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t('lead.title', { title: heading })}
      className="lg:m-auto lg:max-w-lg lg:rounded-2xl"
      footer={
        manager ? (
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={writeManager}
              className={`inline-flex h-12 items-center justify-center gap-2 rounded-xl px-5 ${BUTTON_PRIMARY}`}
            >
              <Send size={18} aria-hidden="true" />
              {t('lead.writeManager')}
            </button>
            <p className="text-center text-xs text-hint">{t('lead.writeManagerHint')}</p>
          </div>
        ) : (
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-field px-5 font-semibold ring-1 ring-line ring-inset"
          >
            {t('lead.close')}
          </button>
        )
      }
    >
      <div className="space-y-4 py-4">
        <p className="flex gap-2.5 rounded-xl bg-field p-3 text-sm text-fg/85">
          <Info size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{t('lead.demoNote')}</span>
        </p>
        {manager ? (
          <div>
            <p className="text-[13px] font-semibold tracking-wide text-hint uppercase">{t('lead.messagePreview')}</p>
            <pre
              className="mt-1.5 rounded-xl bg-field p-3 font-sans text-sm leading-relaxed break-words whitespace-pre-wrap"
              data-testid="lead-message"
            >
              {message}
            </pre>
          </div>
        ) : (
          <p className="text-sm text-hint">{t('lead.noManager')}</p>
        )}
      </div>
    </BottomSheet>
  );
}
