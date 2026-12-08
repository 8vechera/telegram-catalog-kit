// Слой данных ядра: репозиторий каталога в памяти + проверка записей схемой zod.
// Supabase (PostgREST, Storage) — отдельной точкой входа `@catalog-kit/core/supabase` (её читает и vite.config).
export * from './repo';
export * from './validate';
