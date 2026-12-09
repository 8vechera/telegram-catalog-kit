/**
 * Обёртка Telegram Mini App (window.Telegram.WebApp) с безопасными заглушками вне Telegram.
 *
 * Правила:
 * - «В Telegram» = есть непустой initData. В обычном браузере telegram-web-app.js тоже создаёт
 *   объект WebApp, но без initData — его методы там только пишут предупреждения в консоль.
 * - Каждая функция проверяет версию Bot API, где метод появился, и молча ничего не делает,
 *   если метода нет. Ни одна функция не бросает исключение.
 * - Никакой специфики каталога: это общий слой для любых Mini App из packages/core.
 */

/* ------------------------------------------------------------------------------------------------
 * Типы (подмножество https://core.telegram.org/bots/webapps, только то, что используем)
 * --------------------------------------------------------------------------------------------- */

export type TgColorScheme = 'light' | 'dark';

export interface TgThemeParams {
  bg_color?: string;
  text_color?: string;
  hint_color?: string;
  link_color?: string;
  button_color?: string;
  button_text_color?: string;
  secondary_bg_color?: string;
  header_bg_color?: string;
  bottom_bar_bg_color?: string;
  accent_text_color?: string;
  section_bg_color?: string;
  section_header_text_color?: string;
  section_separator_color?: string;
  subtitle_text_color?: string;
  destructive_text_color?: string;
}

export interface TgBackButton {
  isVisible: boolean;
  show(): void;
  hide(): void;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
}

export interface TgMainButtonParams {
  text?: string;
  color?: string;
  text_color?: string;
  has_shine_effect?: boolean;
  is_active?: boolean;
  is_visible?: boolean;
}

export interface TgMainButton {
  text: string;
  isVisible: boolean;
  isActive: boolean;
  setText(text: string): void;
  setParams(params: TgMainButtonParams): void;
  show(): void;
  hide(): void;
  enable(): void;
  disable(): void;
  showProgress(leaveActive?: boolean): void;
  hideProgress(): void;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
}

export type TgImpactStyle = 'light' | 'medium' | 'heavy' | 'rigid' | 'soft';
export type TgNotificationType = 'error' | 'success' | 'warning';

export interface TgHapticFeedback {
  impactOccurred(style: TgImpactStyle): void;
  notificationOccurred(type: TgNotificationType): void;
  selectionChanged(): void;
}

/** Bot API 8.0+: данные геопозиции (точность и прочее — null, если устройство не знает). */
export interface TgLocationData {
  latitude: number;
  longitude: number;
  horizontal_accuracy?: number | null;
}

/** Bot API 8.0+: доступ к геопозиции через Telegram (спрашивает сам Telegram, разрешение — на бота). */
export interface TgLocationManager {
  isInited: boolean;
  isLocationAvailable: boolean;
  isAccessRequested: boolean;
  isAccessGranted: boolean;
  init(callback?: () => void): TgLocationManager;
  /** callback(null) — доступа нет (человек отказал или отключил). */
  getLocation(callback: (data: TgLocationData | null) => void): TgLocationManager;
  /** Экран доступа бота к геопозиции; только в ответ на действие человека. */
  openSettings(): TgLocationManager;
}

export interface TgInitDataUnsafe {
  start_param?: string;
  user?: { id: number; first_name?: string; username?: string; language_code?: string };
}

export type TgEvent =
  | 'themeChanged'
  | 'viewportChanged'
  | 'backButtonClicked'
  | 'mainButtonClicked'
  | 'fullscreenChanged'
  | 'fullscreenFailed'
  | 'safeAreaChanged'
  | 'contentSafeAreaChanged';

export interface TelegramWebApp {
  initData: string;
  initDataUnsafe: TgInitDataUnsafe;
  version: string;
  platform: string;
  colorScheme: TgColorScheme;
  themeParams: TgThemeParams;
  isExpanded: boolean;
  /** Bot API 8.0+: приложение во весь экран (без шапки Telegram; его кнопки — поверх, см. contentSafeAreaInset). */
  isFullscreen?: boolean;
  isVerticalSwipesEnabled?: boolean;
  BackButton: TgBackButton;
  MainButton: TgMainButton;
  HapticFeedback?: TgHapticFeedback;
  /** Bot API 8.0+. */
  LocationManager?: TgLocationManager;
  ready(): void;
  expand(): void;
  close(): void;
  isVersionAtLeast(version: string): boolean;
  /** Bot API 8.0+. Ответ — событие fullscreenChanged (или fullscreenFailed). */
  requestFullscreen?(): void;
  exitFullscreen?(): void;
  setHeaderColor(color: string): void;
  setBackgroundColor(color: string): void;
  enableVerticalSwipes?(): void;
  disableVerticalSwipes?(): void;
  openLink(url: string, options?: { try_instant_view?: boolean }): void;
  openTelegramLink(url: string): void;
  onEvent(event: TgEvent, cb: () => void): void;
  offEvent(event: TgEvent, cb: () => void): void;
}

interface TelegramGlobal {
  Telegram?: { WebApp?: TelegramWebApp };
}

/* ------------------------------------------------------------------------------------------------
 * Определение среды
 * --------------------------------------------------------------------------------------------- */

/** Объект WebApp, если скрипт telegram-web-app.js загружен (в браузере тоже есть, но «пустой»). */
export function getWebApp(): TelegramWebApp | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as TelegramGlobal).Telegram?.WebApp ?? null;
}

/** true только внутри Telegram: есть подписанные данные запуска (initData). */
export function isInTelegram(): boolean {
  const wa = getWebApp();
  return typeof wa?.initData === 'string' && wa.initData.length > 0;
}

/** WebApp, только если мы внутри Telegram и клиент поддерживает нужную версию Bot API. */
function tgAtLeast(version: string): TelegramWebApp | null {
  if (!isInTelegram()) return null;
  const wa = getWebApp();
  if (!wa) return null;
  try {
    return wa.isVersionAtLeast(version) ? wa : null;
  } catch {
    return null;
  }
}

export function isVersionAtLeast(version: string): boolean {
  return tgAtLeast(version) !== null;
}

/** Вызвать метод и проглотить любую ошибку клиента Telegram. */
function safe(fn: () => void): void {
  try {
    fn();
  } catch {
    /* клиент Telegram без метода / старая версия — молча пропускаем */
  }
}

/* ------------------------------------------------------------------------------------------------
 * start_param (ссылки t.me/<bot>/<app>?startapp=car_29928)
 * --------------------------------------------------------------------------------------------- */

/**
 * start_param запуска: из initDataUnsafe (Telegram), иначе из адреса — `?startapp=` (ручная проверка
 * в браузере) или `tgWebAppStartParam` (Telegram Web передаёт так).
 */
export function getStartParam(): string | null {
  const fromTg = getWebApp()?.initDataUnsafe.start_param;
  if (fromTg) return fromTg;
  if (typeof window === 'undefined') return null;
  try {
    const query = new URLSearchParams(window.location.search);
    const fromQuery = query.get('startapp') ?? query.get('tgWebAppStartParam');
    if (fromQuery) return fromQuery;
    // Telegram иногда кладёт параметры запуска в hash: #tgWebAppData=...&tgWebAppStartParam=...
    const hash = window.location.hash.replace(/^#/, '');
    if (hash.includes('tgWebAppStartParam=')) {
      return new URLSearchParams(hash).get('tgWebAppStartParam');
    }
  } catch {
    /* битый адрес — считаем, что параметра нет */
  }
  return null;
}

export interface StartParam {
  /** Часть до первого «_»: `car` в `car_29928`. */
  kind: string;
  /** Часть после первого «_»: `29928`. */
  value: string;
}

/** Telegram разрешает в start_param только A–Z a–z 0–9 _ - (до 512 символов). */
const START_PARAM_RE = /^([A-Za-z][A-Za-z0-9-]{0,31})_([A-Za-z0-9_-]{1,480})$/;

/** `car_29928` → `{ kind: 'car', value: '29928' }`; всё неподходящее → null. */
export function parseStartParam(raw: string | null | undefined): StartParam | null {
  if (!raw) return null;
  const m = START_PARAM_RE.exec(raw.trim());
  if (!m?.[1] || !m[2]) return null;
  return { kind: m[1], value: m[2] };
}

/**
 * Telegram открывает Mini App с параметрами запуска в hash: `#tgWebAppData=…&tgWebAppVersion=…`.
 * SDK (telegram-web-app.js) уже прочитал их и сохранил в sessionStorage, а hash-роутер принял бы
 * такой hash за путь → 404. Приложение с hash-роутингом заменяет его на свой маршрут при старте.
 */
export function isTelegramLaunchHash(hash: string): boolean {
  return /(?:^#|&)tgWebApp[A-Za-z]+=/.test(hash);
}

/* ------------------------------------------------------------------------------------------------
 * Язык пользователя (initDataUnsafe.user.language_code)
 * --------------------------------------------------------------------------------------------- */

/** `language_code` из строки initData (`…&user={"language_code":"ru",…}&…`); нет или битая — null. */
export function languageCodeFromInitData(initData: string): string | null {
  try {
    const user = new URLSearchParams(initData).get('user');
    if (!user) return null;
    const parsed: unknown = JSON.parse(user);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const code = (parsed as Record<string, unknown>)['language_code'];
    return typeof code === 'string' && code !== '' ? code : null;
  } catch {
    return null;
  }
}

/** Ключ sessionStorage, куда telegram-web-app.js сохраняет параметры запуска (его же читает index.html). */
const TG_INIT_PARAMS_KEY = '__telegram__initParams';

/**
 * Язык пользователя Telegram («ru», «en», «ka», «pt-br»…); вне Telegram — null. Работает и ДО загрузки SDK
 * (index.html грузит его асинхронно, а язык нужен при первом рендере): тогда initData берётся из параметров
 * запуска в hash (`#tgWebAppData=…`) или из sessionStorage, куда SDK их сохранил (повторный заход в той же вкладке).
 * Это только подсказка для интерфейса — подпись initData здесь не проверяется.
 */
export function getTelegramLanguageCode(): string | null {
  const fromSdk = getWebApp()?.initDataUnsafe.user?.language_code;
  if (fromSdk) return fromSdk;
  if (typeof window === 'undefined') return null;
  try {
    const hash = window.location.hash.replace(/^#/, '');
    let initData = hash.includes('tgWebAppData=') ? new URLSearchParams(hash).get('tgWebAppData') : null;
    if (!initData) {
      const saved = window.sessionStorage.getItem(TG_INIT_PARAMS_KEY);
      const params: unknown = saved ? JSON.parse(saved) : null;
      const data = typeof params === 'object' && params !== null ? (params as Record<string, unknown>)['tgWebAppData'] : null;
      initData = typeof data === 'string' ? data : null;
    }
    return initData ? languageCodeFromInitData(initData) : null;
  } catch {
    return null; // нет sessionStorage (приватный режим) или битые данные
  }
}

/** Обратная операция: `{car, 29928}` → `car_29928` (для ссылок «поделиться»). */
export function buildStartParam(kind: string, value: string | number): string {
  return `${kind}_${String(value)}`;
}

/* ------------------------------------------------------------------------------------------------
 * Жизненный цикл
 * --------------------------------------------------------------------------------------------- */

export interface InitTelegramOptions {
  /** Раскрыть на всю высоту (по умолчанию да). */
  expand?: boolean;
  /** Цвет шапки Telegram: ключ темы (`bg_color` / `secondary_bg_color`) или #RRGGBB. */
  headerColor?: string;
  /** Цвет фона под приложением (видно при «оттяжке»). */
  backgroundColor?: string;
  /** Применить themeParams как CSS-переменные (по умолчанию да). */
  applyTheme?: boolean;
  /**
   * Во весь экран — только на телефонах (iOS / Android, Bot API 8.0+): на компьютере это развернуло бы окно
   * Telegram. Отступы под строку состояния и кнопки Telegram — CSS-переменные `--safe-top` и `--tg-controls`
   * (styles/theme.css), класс `tg-fullscreen` на <html> — пока приложение во весь экран.
   */
  fullscreen?: boolean;
}

/** Платформы Telegram, где «во весь экран» — это телефон (не окно на компьютере). */
const MOBILE_PLATFORMS: ReadonlySet<string> = new Set(['ios', 'android', 'android_x']);

/** Просить ли полный экран у этого клиента: телефон и Bot API 8.0+. */
export function canRequestFullscreen(platform: string, versionAtLeast8: boolean): boolean {
  return versionAtLeast8 && MOBILE_PLATFORMS.has(platform);
}

let fullscreenListenerAttached = false;

/** Класс `tg-fullscreen` на <html> — по факту (в том числе если полный экран включён в @BotFather). */
function syncFullscreenClass(wa: TelegramWebApp): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('tg-fullscreen', wa.isFullscreen === true);
}

let themeListenerAttached = false;

/**
 * Один раз при старте: ready() + expand() (+ во весь экран на телефоне) + цвета шапки + тема. Вне Telegram — только тема
 * по prefers-color-scheme (CSS сам), ничего больше.
 */
export function initTelegram(options: InitTelegramOptions = {}): void {
  const { expand = true, headerColor, backgroundColor, applyTheme = true, fullscreen = false } = options;
  const wa = isInTelegram() ? getWebApp() : null;
  if (!wa) return;
  safe(() => {
    wa.ready();
  });
  if (expand) {
    safe(() => {
      wa.expand();
    });
  }
  syncFullscreenClass(wa);
  if (!fullscreenListenerAttached) {
    fullscreenListenerAttached = true;
    safe(() => {
      wa.onEvent('fullscreenChanged', () => {
        syncFullscreenClass(wa);
      });
    });
  }
  if (fullscreen && !wa.isFullscreen && canRequestFullscreen(wa.platform, tgAtLeast('8.0') !== null)) {
    safe(() => {
      wa.requestFullscreen?.();
    });
  }
  if (headerColor && tgAtLeast('6.1')) {
    safe(() => {
      wa.setHeaderColor(headerColor);
    });
  }
  if (backgroundColor && tgAtLeast('6.1')) {
    safe(() => {
      wa.setBackgroundColor(backgroundColor);
    });
  }
  if (applyTheme) {
    applyThemeParams();
    if (!themeListenerAttached) {
      themeListenerAttached = true;
      safe(() => {
        wa.onEvent('themeChanged', () => {
          applyThemeParams();
        });
      });
    }
  }
}

/* ------------------------------------------------------------------------------------------------
 * Тема: themeParams → CSS-переменные ядра (--c-*), см. styles/theme.css
 * --------------------------------------------------------------------------------------------- */

/**
 * Какая переменная ядра берётся из какого ключа themeParams (первый найденный).
 * Вне Telegram ничего не ставим — работают значения по умолчанию из theme.css.
 */
export const THEME_VAR_SOURCES: Readonly<Record<string, readonly (keyof TgThemeParams)[]>> = {
  '--c-page': ['secondary_bg_color', 'bg_color'],
  '--c-surface': ['section_bg_color', 'bg_color'],
  '--c-header': ['header_bg_color', 'bg_color'],
  '--c-text': ['text_color'],
  '--c-hint': ['hint_color', 'subtitle_text_color'],
  '--c-link': ['link_color', 'accent_text_color'],
  '--c-button': ['button_color'],
  '--c-button-text': ['button_text_color'],
  '--c-separator': ['section_separator_color'],
  '--c-danger': ['destructive_text_color'],
};

const HEX_RE = /^#[0-9a-f]{3,8}$/i;

/** Посчитать CSS-переменные из themeParams (чистая функция — удобно тестировать). */
export function themeParamsToCssVars(params: TgThemeParams): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [cssVar, keys] of Object.entries(THEME_VAR_SOURCES)) {
    for (const key of keys) {
      const value = params[key];
      if (value && HEX_RE.test(value)) {
        out[cssVar] = value;
        break;
      }
    }
  }
  return out;
}

/** Цветовая схема: из Telegram, иначе из prefers-color-scheme. */
export function getColorScheme(): TgColorScheme {
  const wa = isInTelegram() ? getWebApp() : null;
  if (wa) return wa.colorScheme === 'dark' ? 'dark' : 'light';
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

/**
 * Записать тему Telegram в :root (inline-стили перекрывают значения из theme.css) и выставить
 * data-theme="light|dark". Вне Telegram — ничего не делает: CSS сам следует prefers-color-scheme.
 */
export function applyThemeParams(root?: HTMLElement): void {
  const wa = isInTelegram() ? getWebApp() : null;
  if (!wa || typeof document === 'undefined') return;
  const el = root ?? document.documentElement;
  const vars = themeParamsToCssVars(wa.themeParams);
  for (const [name, value] of Object.entries(vars)) el.style.setProperty(name, value);
  el.dataset['theme'] = wa.colorScheme === 'dark' ? 'dark' : 'light';
}

/** Подписка на смену темы Telegram. Возвращает отписку. */
export function onThemeChanged(cb: () => void): () => void {
  const wa = isInTelegram() ? getWebApp() : null;
  if (!wa) return noop;
  safe(() => {
    wa.onEvent('themeChanged', cb);
  });
  return () => {
    safe(() => {
      wa.offEvent('themeChanged', cb);
    });
  };
}

/* ------------------------------------------------------------------------------------------------
 * Кнопки Telegram
 * --------------------------------------------------------------------------------------------- */

function noop(): void {
  /* заглушка вне Telegram */
}

/** Нативная кнопка «Назад» в шапке Telegram (Bot API 6.1+). */
export const backButton = {
  get supported(): boolean {
    return tgAtLeast('6.1') !== null;
  },
  show(): void {
    const wa = tgAtLeast('6.1');
    if (wa)
      safe(() => {
        wa.BackButton.show();
      });
  },
  hide(): void {
    const wa = tgAtLeast('6.1');
    if (wa)
      safe(() => {
        wa.BackButton.hide();
      });
  },
  /** Подписка на нажатие. Возвращает отписку. */
  onClick(cb: () => void): () => void {
    const wa = tgAtLeast('6.1');
    if (!wa) return noop;
    safe(() => {
      wa.BackButton.onClick(cb);
    });
    return () => {
      safe(() => {
        wa.BackButton.offClick(cb);
      });
    };
  },
};

/** Главная кнопка внизу экрана Telegram. */
export const mainButton = {
  get supported(): boolean {
    return tgAtLeast('6.0') !== null;
  },
  setParams(params: TgMainButtonParams): void {
    const wa = tgAtLeast('6.0');
    if (wa)
      safe(() => {
        wa.MainButton.setParams(params);
      });
  },
  show(): void {
    const wa = tgAtLeast('6.0');
    if (wa)
      safe(() => {
        wa.MainButton.show();
      });
  },
  hide(): void {
    const wa = tgAtLeast('6.0');
    if (wa)
      safe(() => {
        wa.MainButton.hide();
      });
  },
  showProgress(leaveActive = false): void {
    const wa = tgAtLeast('6.0');
    if (wa)
      safe(() => {
        wa.MainButton.showProgress(leaveActive);
      });
  },
  hideProgress(): void {
    const wa = tgAtLeast('6.0');
    if (wa)
      safe(() => {
        wa.MainButton.hideProgress();
      });
  },
  onClick(cb: () => void): () => void {
    const wa = tgAtLeast('6.0');
    if (!wa) return noop;
    safe(() => {
      wa.MainButton.onClick(cb);
    });
    return () => {
      safe(() => {
        wa.MainButton.offClick(cb);
      });
    };
  },
};

/* ------------------------------------------------------------------------------------------------
 * Жесты, ссылки, вибро
 * --------------------------------------------------------------------------------------------- */

/**
 * Вертикальный свайп Telegram сворачивает Mini App. Выключаем на время галереи/листа фильтров,
 * чтобы прокрутка не закрывала приложение (Bot API 7.7+).
 */
export function setVerticalSwipes(enabled: boolean): void {
  const wa = tgAtLeast('7.7');
  if (!wa) return;
  safe(() => {
    if (enabled) wa.enableVerticalSwipes?.();
    else wa.disableVerticalSwipes?.();
  });
}

export function disableVerticalSwipes(): void {
  setVerticalSwipes(false);
}

export function enableVerticalSwipes(): void {
  setVerticalSwipes(true);
}

let swipeLocks = 0;

/**
 * Замок вертикального свайпа со счётчиком: свайп выключен, пока держится хотя бы один замок
 * (свайп галереи, открытый лайтбокс, лист). Иначе закрытие одного включило бы свайп под другим.
 * Возвращает снятие замка (повторный вызов — без эффекта).
 */
export function lockVerticalSwipes(): () => void {
  swipeLocks += 1;
  if (swipeLocks === 1) setVerticalSwipes(false);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    swipeLocks -= 1;
    if (swipeLocks === 0) setVerticalSwipes(true);
  };
}

function openInNewTab(url: string): void {
  if (typeof window === 'undefined') return;
  safe(() => {
    window.open(url, '_blank', 'noopener,noreferrer');
  });
}

/** Ссылка t.me/… внутри Telegram открывается без закрытия Mini App; в браузере — новая вкладка. */
export function openTelegramLink(url: string): void {
  const wa = isInTelegram() ? getWebApp() : null;
  if (wa && /^https:\/\/t\.me\//.test(url)) {
    try {
      wa.openTelegramLink(url);
      return;
    } catch {
      /* старый клиент — откроем как обычную ссылку */
    }
  }
  openInNewTab(url);
}

/** Внешняя ссылка: в Telegram — встроенным браузером, иначе новая вкладка. */
export function openLink(url: string): void {
  const wa = isInTelegram() ? getWebApp() : null;
  if (wa) {
    try {
      wa.openLink(url);
      return;
    } catch {
      /* fallthrough */
    }
  }
  openInNewTab(url);
}

/** Тактильная отдача (Bot API 6.1+). Вне Telegram — ничего. */
export const haptic = {
  impact(style: TgImpactStyle = 'light'): void {
    const wa = tgAtLeast('6.1');
    if (wa?.HapticFeedback)
      safe(() => {
        wa.HapticFeedback?.impactOccurred(style);
      });
  },
  notification(type: TgNotificationType): void {
    const wa = tgAtLeast('6.1');
    if (wa?.HapticFeedback)
      safe(() => {
        wa.HapticFeedback?.notificationOccurred(type);
      });
  },
  selection(): void {
    const wa = tgAtLeast('6.1');
    if (wa?.HapticFeedback)
      safe(() => {
        wa.HapticFeedback?.selectionChanged();
      });
  },
};

/* ------------------------------------------------------------------------------------------------
 * Геопозиция через Telegram (Bot API 8.0+, LocationManager)
 * В WebView Telegram navigator.geolocation работает не во всех клиентах; LocationManager спрашивает доступ сам
 * Telegram (одно разрешение на бота). Вне Telegram и в старых клиентах — 'unsupported': пусть приложение
 * спросит браузер (navigator.geolocation).
 * --------------------------------------------------------------------------------------------- */

export type TgLocationResult =
  | { status: 'ok'; lat: number; lng: number; accuracyM: number | null }
  /** Человек не дал доступ (или выключил): повторный запрос молча вернёт то же — нужен openTelegramLocationSettings(). */
  | { status: 'denied' }
  /** На устройстве нет геолокации или Telegram не ответил. */
  | { status: 'unavailable' }
  /** Не Telegram или клиент старше 8.0. */
  | { status: 'unsupported' };

function locationManager(): TgLocationManager | null {
  return tgAtLeast('8.0')?.LocationManager ?? null;
}

function initLocationManager(lm: TgLocationManager, timeoutMs: number): Promise<boolean> {
  if (lm.isInited) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve(false);
    }, timeoutMs);
    try {
      lm.init(() => {
        clearTimeout(timer);
        resolve(true);
      });
    } catch {
      clearTimeout(timer);
      resolve(false);
    }
  });
}

/**
 * Где человек сейчас — через Telegram. Первый раз Telegram сам показывает запрос доступа: пока человек думает, не
 * торопим (2 минуты); когда доступ уже спрошен — ответ должен прийти за `timeoutMs`.
 */
export async function requestTelegramLocation(timeoutMs = 15_000): Promise<TgLocationResult> {
  const lm = locationManager();
  if (!lm) return { status: 'unsupported' };
  if (!(await initLocationManager(lm, timeoutMs)) || !lm.isLocationAvailable) return { status: 'unavailable' };
  const wait = lm.isAccessRequested ? timeoutMs : 120_000;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve({ status: 'unavailable' });
    }, wait);
    try {
      lm.getLocation((data) => {
        clearTimeout(timer);
        if (data && Number.isFinite(data.latitude) && Number.isFinite(data.longitude)) {
          resolve({ status: 'ok', lat: data.latitude, lng: data.longitude, accuracyM: data.horizontal_accuracy ?? null });
        } else {
          resolve({ status: 'denied' });
        }
      });
    } catch {
      clearTimeout(timer);
      resolve({ status: 'unavailable' });
    }
  });
}

/** Доступ уже спрашивали, и человек отказал: getLocation молча вернёт null — поможет только экран настроек. */
export function isTelegramLocationDenied(): boolean {
  const lm = locationManager();
  return lm !== null && lm.isInited && lm.isAccessRequested && !lm.isAccessGranted;
}

/** Открыть экран доступа бота к геопозиции. Вызывать прямо в обработчике нажатия — иначе Telegram откажет. */
export function openTelegramLocationSettings(): boolean {
  const lm = locationManager();
  if (!lm?.isInited) return false;
  try {
    lm.openSettings();
    return true;
  } catch {
    return false;
  }
}

/** Ссылка «Поделиться» через Telegram: t.me/share/url?url=…&text=… */
export function buildShareUrl(url: string, text?: string): string {
  const params = new URLSearchParams({ url });
  if (text) params.set('text', text);
  return `https://t.me/share/url?${params.toString()}`;
}

/** Публичный username Telegram: 5–32 символа, латиница/цифры/«_», начинается с буквы. */
const TG_USERNAME_RE = /^[A-Za-z][A-Za-z0-9_]{3,31}$/;

/** `@name`, `name`, `https://t.me/name` → `name`; всё остальное → null. */
export function normalizeTelegramUsername(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const name = raw
    .trim()
    .replace(/^https?:\/\/t\.me\//i, '')
    .replace(/^@/, '')
    .replace(/\/+$/, '');
  return TG_USERNAME_RE.test(name) ? name : null;
}

/** Личка в Telegram с готовым текстом в поле ввода: t.me/<username>?text=… */
export function buildDirectMessageUrl(username: string, text?: string): string {
  const base = `https://t.me/${username}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}
