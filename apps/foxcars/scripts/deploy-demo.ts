/**
 * Деплой на GitHub Pages → публичный репо с одним собранным сайтом (по умолчанию 8vechera/foxcars-demo,
 * ветка main, Pages из корня). Исходники и внутренние заметки туда не попадают — проверяется перед отправкой.
 *
 * Данные (`--data`):
 *   supabase (по умолчанию) — настоящие лоты из Supabase; во фронт идут ТОЛЬКО адрес проекта и
 *     publishable-ключ из ~/.secrets/foxcars.env (он публичный по замыслу, читать можно лишь опубликованное);
 *     секретный ключ скрипт не читает, а сборка проверяется на `sb_secret_`;
 *   fixtures — выдуманные машины (демо без базы).
 * Заодно кладёт в репо демо GitHub Actions «пинг» базы раз в сутки: бесплатный Supabase засыпает
 * после недели без запросов.
 *
 * Запуск: `npm run deploy:demo -w @catalog-kit/foxcars [-- --data=fixtures]` (нужен git-доступ к репо).
 * Другой репо: переменная DEMO_REPO; файл секретов: FOXCARS_SECRETS.
 * Автор коммитов в публичном репо — анонимный адрес GitHub (DEMO_GIT_NAME / DEMO_GIT_EMAIL), а не личная
 * почта из ~/.gitconfig: до 08.12 она светилась в каждом коммите демо.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { APP_LANG } from '../src/i18n/locale.ts';

const REPO = process.env['DEMO_REPO'] ?? 'https://github.com/8vechera/foxcars-demo.git';
/** Анонимный адрес GitHub (Settings → Emails): коммит привязан к аккаунту 8vechera, почта не видна. */
const AUTHOR_NAME = process.env['DEMO_GIT_NAME'] ?? 'Anton';
const AUTHOR_EMAIL = process.env['DEMO_GIT_EMAIL'] ?? '304717854+8vechera@users.noreply.github.com';
const appDir = resolve(import.meta.dirname, '..');
const outDir = join(appDir, 'dist-demo');
const dataArg = process.argv.find((a) => a.startsWith('--data='))?.slice('--data='.length) ?? 'supabase';
if (dataArg !== 'supabase' && dataArg !== 'fixtures') throw new Error(`--data: supabase | fixtures, а не ${dataArg}`);
const data: 'supabase' | 'fixtures' = dataArg;

function run(cmd: string, args: string[], cwd: string, env: Record<string, string | undefined> = {}): string {
  return execFileSync(cmd, args, {
    cwd,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  }).trim();
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

/** Только два публичных значения из файла секретов (секретный ключ не читаем вовсе). */
function publicSupabase(): { url: string; key: string } {
  const file = process.env['FOXCARS_SECRETS'] ?? join(homedir(), '.secrets', 'foxcars.env');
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

const sb = data === 'supabase' ? publicSupabase() : null;

// 1. Сборка. Переменные процесса у Vite важнее .env-файлов; ник менеджера — пустой.
const viteBin = join(dirname(createRequire(import.meta.url).resolve('vite/package.json')), 'bin', 'vite.js');
console.log(`Сборка (${data === 'supabase' ? 'данные из Supabase' : 'фикстуры'}) → dist-demo/`);
run(process.execPath, [viteBin, 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'warn'], appDir, {
  VITE_DATA_SOURCE: data,
  VITE_SUPABASE_URL: sb?.url ?? '',
  VITE_SUPABASE_PUBLISHABLE_KEY: sb?.key ?? '',
  VITE_MANAGER_USERNAME: '',
});

// 2. Проверки: нет данных FoxCars и dev-эндпоинта, нет секретного ключа, демо закрыто от поисковиков.
const files = walk(outDir).map((f) => relative(outDir, f).replaceAll('\\', '/'));
const problems: string[] = [];
const banned = files.filter((f) => /\.(webp|jpe?g|png|mp4|jsonl)$|cars\.json$|_import/i.test(f));
if (banned.length > 0) problems.push(`лишние файлы: ${banned.join(', ')}`);
const indexHtml = readFileSync(join(outDir, 'index.html'), 'utf8');
if (!indexHtml.includes('noindex')) problems.push('в index.html нет noindex');
if (!files.includes('robots.txt')) problems.push('нет robots.txt');
for (const f of files.filter((x) => /\.(js|html|css)$/.test(x))) {
  const text = readFileSync(join(outDir, f), 'utf8');
  if (text.includes('/__import/')) problems.push(`${f}: ссылка на /__import/`);
  if (text.includes('sb_secret_') || /service_role/.test(text)) problems.push(`${f}: похоже на секретный ключ!`);
}
if (sb && !indexHtml.includes(sb.url)) problems.push('в index.html нет предзагрузки данных Supabase');
if (problems.length > 0) {
  console.error(`Стоп, сборка не прошла проверку:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
const sizeKb = Math.round(files.reduce((n, f) => n + statSync(join(outDir, f)).size, 0) / 1024);
console.log(`Файлы в порядке: ${String(files.length)} шт., ${String(sizeKb)} КБ`);

// 3. Дымовая проверка ИМЕННО этой сборки (Edge): браузер, Mini App, Mini App со startapp. 01.12
// сборка получила две копии React (см. resolve.dedupe в vite.config.ts) — падала только на этом бандле:
// e2e собирают свой (чуть другой) и были зелёные. Любая ошибка в консоли — стоп, на сайт не уходит.
const { preview } = await import('vite');
const { chromium } = await import('@playwright/test');
const server = await preview({ root: appDir, logLevel: 'warn', build: { outDir }, preview: { port: 5178, strictPort: true } });
const base = 'http://localhost:5178/';
const initData = `user=${encodeURIComponent('{"id":1,"first_name":"Test"}')}&auth_date=1700000000&hash=00`;
const tg = `#tgWebAppData=${encodeURIComponent(initData)}&tgWebAppVersion=8.0&tgWebAppPlatform=ios`;
const browser = await chromium.launch({ channel: 'msedge' });
const smokeFailures: string[] = [];
/** Счётчик «Найдено 533 машины» / «1,058 cars found» — на любом языке интерфейса (src/i18n/locale.ts). */
const FOUND = /[\d,]+ cars? found|Найден[оа] \d/;
/** Открыть сборку и дождаться текста; вернуть номер первого лота в каталоге (для проверки startapp). */
async function smoke(name: string, hash: string, expected: RegExp): Promise<string | null> {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().split('\n')[0] ?? '');
  });
  await page.goto(base + hash);
  const ok = await page
    .getByText(expected)
    .first()
    .waitFor({ timeout: 20_000 })
    .then(() => true, () => false);
  // заставка обязана уйти сама (иначе сайт закрыт ею навсегда)
  const splashGone = await page
    .locator('#fc-splash')
    .waitFor({ state: 'detached', timeout: 12_000 })
    .then(() => true, () => false);
  const href = ok ? await page.locator('main a[href*="/car/fc-"]').first().getAttribute('href').catch(() => null) : null;
  // интерфейс не на русском — на странице ни одной кириллической буквы: данные в базе по-русски, подписи — из
  // словаря (02.12 сборка получила вторую копию react-i18next — штаты и повреждения остались по-русски)
  const cyrillic =
    ok && APP_LANG !== 'ru'
      ? ((await page.locator('body').innerText()).match(/\S*[А-Яа-яЁё]\S*/g) ?? []).slice(0, 5)
      : [];
  if (cyrillic.length > 0) errors.push(`кириллица в интерфейсе (${APP_LANG}): ${cyrillic.join(', ')}`);
  if (!ok || !splashGone || errors.length > 0) {
    const why = `${ok ? '' : 'не отрисовалось; '}${splashGone ? '' : 'заставка не ушла; '}`;
    smokeFailures.push(`${name}: ${why}${errors.join(' | ')}`);
  } else {
    console.log(`  ✓ ${name}`);
  }
  await context.close();
  return /fc-(\d+)/.exec(href ?? '')?.[1] ?? null;
}
try {
  const post = await smoke('браузер', '#/', FOUND);
  await smoke('Mini App', tg, FOUND);
  if (post === null) smokeFailures.push('не нашёл ни одной машины в каталоге');
  else await smoke(`Mini App, startapp=car_${post}`, `${tg}&tgWebAppStartParam=car_${post}`, /VIN/);
} finally {
  await browser.close();
  await server.close();
}
if (smokeFailures.length > 0) {
  console.error(`Стоп, сборка не работает:\n- ${smokeFailures.join('\n- ')}`);
  process.exit(1);
}

// «Пинг» базы раз в сутки (GitHub Actions в публичном репо демо — бесплатно). Ключ publishable — публичный.
function keepAliveWorkflow(url: string, key: string): string {
  return `# Создаётся scripts/deploy-demo.ts (catalog-kit). Бесплатный Supabase засыпает после недели без запросов.
name: keep-supabase-awake
on:
  schedule:
    - cron: '17 6 * * *'
  workflow_dispatch:
permissions: {}
jobs:
  ping:
    runs-on: ubuntu-latest
    timeout-minutes: 2
    steps:
      - run: curl -fsS -o /dev/null -w "HTTP %{http_code}\\n" "${url}/rest/v1/cars?select=id&limit=1&apikey=${key}"
`;
}

// 4. Публикация: клон репо демо во временную папку → заменить содержимое → коммит → push.
const sourceSha = run('git', ['rev-parse', '--short', 'HEAD'], appDir);
const dirty = run('git', ['status', '--porcelain'], appDir) !== '' ? ' (+ незакоммиченные правки)' : '';
const tmp = mkdtempSync(join(tmpdir(), 'foxcars-demo-'));
try {
  run('git', ['clone', '--quiet', '--depth', '1', REPO, tmp], appDir);
  run('git', ['config', 'core.autocrlf', 'false'], tmp); // файлы сборки — как есть (LF), без предупреждений
  // автор И коммиттер — анонимные (локальный конфиг клона важнее ~/.gitconfig)
  run('git', ['config', 'user.name', AUTHOR_NAME], tmp);
  run('git', ['config', 'user.email', AUTHOR_EMAIL], tmp);
  for (const name of readdirSync(tmp)) if (name !== '.git') rmSync(join(tmp, name), { recursive: true, force: true });
  cpSync(outDir, tmp, { recursive: true });
  writeFileSync(join(tmp, '.nojekyll'), ''); // отдавать как есть, без Jekyll
  if (sb) {
    mkdirSync(join(tmp, '.github', 'workflows'), { recursive: true });
    writeFileSync(join(tmp, '.github', 'workflows', 'keep-supabase-awake.yml'), keepAliveWorkflow(sb.url, sb.key));
  }
  run('git', ['add', '-A'], tmp);
  if (run('git', ['status', '--porcelain'], tmp) === '') {
    console.log('Изменений нет — сайт уже актуален.');
  } else {
    run('git', ['commit', '--quiet', '-m', `deploy (${data}): catalog-kit ${sourceSha}${dirty}`], tmp);
    run('git', ['push', '--quiet', 'origin', 'HEAD:main'], tmp);
    console.log(`Отправлено в ${REPO} (${data}, catalog-kit ${sourceSha}${dirty}). Pages обновится за ~30 с.`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
