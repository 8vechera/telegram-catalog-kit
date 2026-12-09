/**
 * Константы данных без zod: их читают модули главного чанка (listing.ts) и фикстуры. Сами схемы (schema.ts, zod) нужны
 * только при проверке пришедших строк — в чанках local-json / supabase, — и в главный бандл не попадают.
 */
import type { FxRate } from './schema';

/** Языки данных (ключи объектов I18n в базе). Порядок — как в контракте. */
export const DATA_LANGS = ['ru', 'en', 'ka'] as const;
export type Lang = (typeof DATA_LANGS)[number];

/** Курс для локальной выгрузки и фикстур (в файле курса нет — DATA-CONTRACT.md, раздел 6). */
export const LOCAL_FX_RATE: FxRate = { rate_date: '2026-12-07', usd_gel: 2.5902 };
