// Переменные окружения Vite (moduleDetection: force → объявляем через declare global).
declare global {
  interface ImportMetaEnv {
    /**
     * Источник данных: `local` (dev, по умолчанию — выгрузка _import/, нет её — фикстуры) | `fixtures` (выдуманные
     * квартиры: production-демо и e2e) | `supabase` (нужны два параметра ниже).
     */
    readonly VITE_DATA_SOURCE?: 'local' | 'fixtures' | 'supabase';
    /** Supabase: адрес проекта и publishable-ключ (`sb_publishable_…`: публичный, читает только опубликованное — RLS). */
    readonly VITE_SUPABASE_URL?: string;
    readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
    /**
     * Название в шапке. Не задано — нейтральное «Tbilisi Rentals» (спек: имени риелтора в демо нет). В dev на выгрузке
     * vite.config подставляет название канала из _import/channel/meta.json (в git и в сборку не попадает).
     */
    readonly VITE_BRAND_NAME?: string;
    /** Аватар в шапке (URL). Не задан — монограмма (src/components/BrandLogo.tsx). В dev на выгрузке — аватар канала. */
    readonly VITE_BRAND_AVATAR?: string;
    /**
     * Заявки (P3): адрес функции tbilisi-lead (`https://<ref>.supabase.co/functions/v1/tbilisi-lead`). Не задан (dev,
     * фикстуры) — отправка «демо» (уведомление). Задаёт сборка демо (scripts/deploy-demo.ts).
     */
    readonly VITE_LEAD_URL?: string;
    /** Бот каталога (username без @): вне Telegram форма заявки ведёт в него — `t.me/<бот>?startapp=<номер>`. */
    readonly VITE_BOT_USERNAME?: string;
  }
}

export {};
