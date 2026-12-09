/**
 * Выкладка демо Тбилиси на GitHub Pages → публичный репо с одним собранным сайтом (site.ts: DEMO_REPO, ветка main,
 * Pages из корня). Исходники и внутренние заметки туда не попадают — проверяется перед отправкой.
 *
 * Данные (`--data`):
 *   supabase (по умолчанию) — квартиры из песочницы Supabase; во фронт идут ТОЛЬКО адрес проекта и publishable-ключ
 *     из ~/.secrets/tbilisi.env (публичный по замыслу: читает лишь опубликованное); секретный ключ скрипт не читает,
 *     а сборка проверяется на `sb_secret_`. Заявки — функция tbilisi-lead (выкладка — deploy-bot.ts), бот — его
 *     username (DEMO_BOT или site.ts);
 *   fixtures — выдуманные квартиры, заявки — «демо».
 * Имени и контактов риелтора в сборке нет (шапка — нейтральное название); демо закрыто от поисковиков. «Пинг» базы
 * не нужен: песочницу будит репо демо FoxCars (тот же проект Supabase).
 *
 * Запуск: `npm run deploy:demo -w @catalog-kit/tbilisi [-- --data=fixtures]` (нужен git-доступ к репо).
 * Автор коммитов — анонимный адрес GitHub (DEMO_GIT_NAME / DEMO_GIT_EMAIL), без Co-Authored-By (публичный репо).
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { BOT_USERNAME, DEMO_REPO, DEMO_URL, functionUrl, LEAD_FUNCTION, secretsFile } from './site.ts';

const REPO = `https://github.com/${DEMO_REPO}.git`;
/** Анонимный адрес GitHub (Settings → Emails): коммит привязан к аккаунту, почта не видна. */
const AUTHOR_NAME = process.env['DEMO_GIT_NAME'] ?? 'Anton';
const AUTHOR_EMAIL = process.env['DEMO_GIT_EMAIL'] ?? '304717854+8vechera@users.noreply.github.com';
const BOT = process.env['DEMO_BOT'] ?? BOT_USERNAME;
const appDir = resolve(import.meta.dirname, '..');
const outDir = join(appDir, 'dist-demo');
const dataArg = process.argv.find((a) => a.startsWith('--data='))?.slice('--data='.length) ?? 'supabase';
if (dataArg !== 'supabase' && dataArg !== 'fixtures') throw new Error(`--data: supabase | fixtures, а не ${dataArg}`);
const data: 'supabase' | 'fixtures' = dataArg;

function run(cmd: string, args: string[], cwd: string, env: Record<string, string | undefined> = {}): string {
  return execFileSync(cmd, args, { cwd, env: { ...process.env, ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

/** Только два публичных значения из файла секретов (секретный ключ не читаем вовсе). */
function publicSupabase(): { url: string; key: string } {
  const file = secretsFile();
  if (!existsSync(file)) throw new Error(`нет ${file}`);
  const pick = (name: string): string => {
    const line = readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .find((l) => l.trim().startsWith(`${name}=`));
    return (line?.slice(line.indexOf('=') + 1).trim() ?? '').replace(/^(['"])(.*)\1$/, '$2');
  };
  const url = pick('SUPABASE_URL').replace(/\/+$/, '');
  const key = pick('SUPABASE_PUBLISHABLE_KEY');
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)) throw new Error('SUPABASE_URL не похож на https://<ref>.supabase.co');
  if (!key.startsWith('sb_publishable_')) throw new Error('SUPABASE_PUBLISHABLE_KEY должен начинаться с sb_publishable_');
  return { url, key };
}

/**
 * Имена канала и контактов риелтора — из выгрузки (`_import/channel/meta.json`, не в git), как у импорта:
 * в коде их нет, чтобы не светить в публичном портфолио. На настоящих данных без этого файла — стоп.
 */
function privateNames(): string[] {
  const file = join(appDir, '_import', 'channel', 'meta.json');
  if (!existsSync(file)) {
    if (data === 'supabase') throw new Error('нет _import/channel/meta.json — не с чем сверять сборку на контакты риелтора');
    return [];
  }
  const meta = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  return ['username', 'contact_in_description', 'contact_in_posts']
    .map((k) => meta[k])
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim().replace(/^@/, '').toLowerCase())
    .filter((v) => v.length >= 4);
}

const sb = data === 'supabase' ? publicSupabase() : null;
const names = privateNames();
const leadUrl = sb ? functionUrl(sb.url, LEAD_FUNCTION) : '';

// 1. Сборка. Переменные процесса у Vite важнее .env-файлов; название и аватар в шапке — нейтральные.
const viteBin = join(dirname(createRequire(import.meta.url).resolve('vite/package.json')), 'bin', 'vite.js');
console.log(`Сборка (${data === 'supabase' ? 'квартиры из Supabase, заявки — в бота' : 'фикстуры'}) → dist-demo/`);
run(process.execPath, [viteBin, 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'warn'], appDir, {
  VITE_DATA_SOURCE: data,
  VITE_SUPABASE_URL: sb?.url ?? '',
  VITE_SUPABASE_PUBLISHABLE_KEY: sb?.key ?? '',
  VITE_LEAD_URL: leadUrl,
  VITE_BOT_USERNAME: sb ? BOT : '',
  VITE_BRAND_NAME: '',
  VITE_BRAND_AVATAR: '',
});

// 2. Проверки: нет фото и выгрузки, нет секретного ключа и контактов риелтора, демо закрыто от поисковиков.
const files = walk(outDir).map((f) => relative(outDir, f).replaceAll('\\', '/'));
const problems: string[] = [];
const banned = files.filter((f) => /\.(webp|jpe?g|png|mp4|jsonl)$|_import/i.test(f));
if (banned.length > 0) problems.push(`лишние файлы: ${banned.join(', ')}`);
const indexHtml = readFileSync(join(outDir, 'index.html'), 'utf8');
if (!indexHtml.includes('noindex')) problems.push('в index.html нет noindex');
if (!files.includes('robots.txt')) problems.push('нет robots.txt');
const texts = files.filter((x) => /\.(js|html|css|json)$/.test(x)).map((f) => [f, readFileSync(join(outDir, f), 'utf8')] as const);
for (const [f, text] of texts) {
  if (text.includes('/__import/')) problems.push(`${f}: ссылка на /__import/`);
  if (text.includes('sb_secret_') || /service_role/.test(text)) problems.push(`${f}: похоже на секретный ключ!`);
  if (names.some((n) => text.toLowerCase().includes(n))) problems.push(`${f}: имя канала / контакт риелтора`);
}
if (sb) {
  if (!indexHtml.includes(sb.url)) problems.push('в index.html нет предзагрузки данных Supabase');
  if (!texts.some(([, t]) => t.includes(leadUrl))) problems.push('в сборке нет адреса функции заявок');
  if (!texts.some(([, t]) => t.includes(BOT))) problems.push('в сборке нет бота');
}
if (problems.length > 0) {
  console.error(`Стоп, сборка не прошла проверку:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
const sizeKb = Math.round(files.reduce((n, f) => n + statSync(join(outDir, f)).size, 0) / 1024);
console.log(`Файлы в порядке: ${String(files.length)} шт., ${String(sizeKb)} КБ`);

// 3. Дымовая проверка ИМЕННО этой сборки (Edge): браузер, Mini App (настоящий SDK), startapp. Бандл сайта собран
// иначе, чем в e2e (у FoxCars 01.12 и 02.12 ломался только он) — любая ошибка в консоли: стоп, на сайт не уходит.
const { preview } = await import('vite');
const { chromium } = await import('@playwright/test');
const server = await preview({ root: appDir, logLevel: 'warn', build: { outDir }, preview: { port: 5179, strictPort: true } });
const base = 'http://localhost:5179/';
const initData = `user=${encodeURIComponent('{"id":1,"first_name":"Test","language_code":"en"}')}&auth_date=1700000000&hash=00`;
const tg = `#tgWebAppData=${encodeURIComponent(initData)}&tgWebAppVersion=8.0&tgWebAppPlatform=ios`;
const browser = await chromium.launch({ channel: 'msedge' });
const smokeFailures: string[] = [];
const FOUND = /^\d+ flats?$/;

/** Открыть сборку, дождаться текста `expected` (null — счётчик каталога); `checkRequest` — заявка ведёт в бота. Вернуть номер первой квартиры. */
async function smoke(name: string, hash: string, expected: string | null, checkRequest = false): Promise<string | null> {
  const context = await browser.newContext({ viewport: { width: 430, height: 932 }, locale: 'en-US' });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().split('\n')[0] ?? '');
  });
  await page.goto(base + hash);
  const target = expected === null ? page.getByTestId('found-count').getByText(FOUND) : page.getByText(expected).first();
  const ok = await target.waitFor({ timeout: 20_000 }).then(
    () => true,
    () => false,
  );
  const id = ok ? /listing\/(\d+)/.exec((await page.getByTestId('listing-card').first().getAttribute('href').catch(() => null)) ?? '')?.[1] : null;
  // английский интерфейс: ни кириллицы, ни грузинского (кроме переключателя языка — в нём все три)
  const switchWords = new Set((await page.locator('[data-lang-switch]').allInnerTexts()).join(' ').split(/\s+/));
  const foreign = ok
    ? ((await page.locator('body').innerText()).match(/\S*[А-Яа-яЁё\u10A0-\u10FF]\S*/g) ?? []).filter((w) => !switchWords.has(w)).slice(0, 5)
    : [];
  if (foreign.length > 0) errors.push(`чужие буквы в английском интерфейсе: ${foreign.join(', ')}`);
  if (ok && checkRequest && id) {
    await page.getByTestId('listing-card').first().click();
    await page.getByTestId('contact-telegram').click();
    const button = await page
      .getByTestId('request-open-telegram')
      .waitFor({ timeout: 10_000 })
      .then(
        () => true,
        () => false,
      );
    if (!button) errors.push('заявка вне Telegram не ведёт в бота');
  }
  if (!ok || errors.length > 0) smokeFailures.push(`${name}: ${ok ? '' : 'не отрисовалось; '}${errors.join(' | ')}`);
  else console.log(`  ✓ ${name}`);
  await context.close();
  return id ?? null;
}
try {
  const id = await smoke('браузер', '#/', null, sb !== null);
  await smoke('Mini App', tg, null);
  if (id === null) smokeFailures.push('не нашёл ни одной квартиры в каталоге');
  else await smoke(`Mini App, startapp=${id}`, `${tg}&tgWebAppStartParam=${id}`, `Listing #${id}`);
} finally {
  await browser.close();
  await server.close();
}
if (smokeFailures.length > 0) {
  console.error(`Стоп, сборка не работает:\n- ${smokeFailures.join('\n- ')}`);
  process.exit(1);
}

// 4. Публикация: клон репо демо во временную папку → заменить содержимое → коммит → push.
const sourceSha = run('git', ['rev-parse', '--short', 'HEAD'], appDir);
const dirty = run('git', ['status', '--porcelain'], appDir) !== '' ? ' (+ незакоммиченные правки)' : '';
const tmp = mkdtempSync(join(tmpdir(), 'tbilisi-demo-'));
try {
  run('git', ['clone', '--quiet', '--depth', '1', REPO, tmp], appDir);
  run('git', ['config', 'core.autocrlf', 'false'], tmp); // файлы сборки — как есть (LF)
  // автор И коммиттер — анонимные (локальный конфиг клона важнее ~/.gitconfig)
  run('git', ['config', 'user.name', AUTHOR_NAME], tmp);
  run('git', ['config', 'user.email', AUTHOR_EMAIL], tmp);
  for (const name of readdirSync(tmp)) if (name !== '.git') rmSync(join(tmp, name), { recursive: true, force: true });
  cpSync(outDir, tmp, { recursive: true });
  writeFileSync(join(tmp, '.nojekyll'), ''); // отдавать как есть, без Jekyll
  run('git', ['add', '-A'], tmp);
  if (run('git', ['status', '--porcelain'], tmp) === '') {
    console.log('Изменений нет — сайт уже актуален.');
  } else {
    run('git', ['commit', '--quiet', '-m', `deploy (${data}): catalog-kit ${sourceSha}${dirty}`], tmp);
    run('git', ['push', '--quiet', 'origin', 'HEAD:main'], tmp);
    console.log(`Отправлено в ${DEMO_REPO} (${data}, catalog-kit ${sourceSha}${dirty}). Pages обновится за ~30 с: ${DEMO_URL}`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
