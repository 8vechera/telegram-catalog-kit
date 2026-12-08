/**
 * Генерация JSON Schema для _import/cars.json из Zod-схемы приложения.
 *   npm run gen:schema   (из корня или из apps/foxcars)
 * Запускается Node напрямую (встроенное снятие типов в Node 24), без сборщика.
 * Тест src/data/schema.test.ts падает, если закоммиченная схема отстала от Zod.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCarsJsonSchema } from '../src/data/schema.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '../schema/cars.schema.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(buildCarsJsonSchema(), null, 2)}\n`, 'utf8');
console.log(`JSON Schema → ${out}`);
