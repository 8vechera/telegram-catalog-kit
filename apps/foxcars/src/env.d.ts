// Переменные окружения Vite (moduleDetection: force → объявляем через declare global).
declare global {
  interface ImportMetaEnv {
    /** Источник данных: local (dev, _import/cars.json) | fixtures | supabase (P2). */
    readonly VITE_DATA_SOURCE?: 'local' | 'fixtures' | 'supabase';
    /**
     * Ник менеджера в Telegram (без @) для кнопки «Написать менеджеру». Не задан — кнопка скрыта.
     * Реальный аккаунт клиента сюда не подставляем без договорённости.
     */
    readonly VITE_MANAGER_USERNAME?: string;
    /** Supabase: адрес проекта и publishable-ключ (публичный; читать можно только опубликованное — RLS). */
    readonly VITE_SUPABASE_URL?: string;
    readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  }
}

export {};
