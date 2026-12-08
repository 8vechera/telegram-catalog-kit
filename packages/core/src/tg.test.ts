import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyThemeParams,
  backButton,
  buildDirectMessageUrl,
  buildShareUrl,
  buildStartParam,
  canRequestFullscreen,
  getColorScheme,
  getStartParam,
  haptic,
  initTelegram,
  isInTelegram,
  isTelegramLaunchHash,
  lockVerticalSwipes,
  mainButton,
  normalizeTelegramUsername,
  openTelegramLink,
  parseStartParam,
  setVerticalSwipes,
  themeParamsToCssVars,
  type TelegramWebApp,
} from './tg';

describe('parseStartParam', () => {
  it('parses kind_value', () => {
    expect(parseStartParam('car_29928')).toEqual({ kind: 'car', value: '29928' });
    expect(parseStartParam('flat_tb-12_a')).toEqual({ kind: 'flat', value: 'tb-12_a' });
    expect(buildStartParam('car', 29928)).toBe('car_29928');
  });

  it('rejects junk', () => {
    expect(parseStartParam(null)).toBeNull();
    expect(parseStartParam('')).toBeNull();
    expect(parseStartParam('car')).toBeNull();
    expect(parseStartParam('car_')).toBeNull();
    expect(parseStartParam('_123')).toBeNull();
    expect(parseStartParam('car_12;drop')).toBeNull();
  });
});

describe('isTelegramLaunchHash', () => {
  it('detects Telegram launch params in hash', () => {
    expect(isTelegramLaunchHash('#tgWebAppData=query_id%3D1&tgWebAppVersion=8.0')).toBe(true);
    expect(isTelegramLaunchHash('#/?a=1&tgWebAppStartParam=car_1')).toBe(true);
    expect(isTelegramLaunchHash('#/car/fc-1')).toBe(false);
    expect(isTelegramLaunchHash('')).toBe(false);
  });
});

describe('outside Telegram (no window)', () => {
  it('all calls are safe no-ops', () => {
    expect(isInTelegram()).toBe(false);
    expect(getStartParam()).toBeNull();
    expect(getColorScheme()).toBe('light');
    expect(backButton.supported).toBe(false);
    expect(() => {
      initTelegram();
      backButton.show();
      backButton.hide();
      backButton.onClick(() => undefined)();
      mainButton.setParams({ text: 'x' });
      mainButton.show();
      haptic.impact();
      haptic.selection();
      setVerticalSwipes(false);
      applyThemeParams();
      openTelegramLink('https://t.me/x');
    }).not.toThrow();
  });
});

describe('themeParamsToCssVars', () => {
  it('maps with fallbacks and ignores non-hex', () => {
    expect(
      themeParamsToCssVars({
        bg_color: '#ffffff',
        text_color: '#000000',
        secondary_bg_color: '#efeff3',
        hint_color: 'red; background:url(x)',
        button_color: '#2481cc',
      }),
    ).toEqual({
      '--c-page': '#efeff3',
      '--c-surface': '#ffffff',
      '--c-header': '#ffffff',
      '--c-text': '#000000',
      '--c-button': '#2481cc',
    });
  });
});

describe('inside Telegram (fake WebApp)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubTelegram(version: string, initData = 'query_id=1&hash=abc', platform = 'android') {
    const wa = {
      initData,
      initDataUnsafe: { start_param: 'car_42' },
      version,
      platform,
      isFullscreen: false as boolean,
      colorScheme: 'dark',
      themeParams: { bg_color: '#212121', text_color: '#ffffff' },
      isExpanded: false,
      BackButton: { isVisible: false, show: vi.fn(), hide: vi.fn(), onClick: vi.fn(), offClick: vi.fn() },
      MainButton: {
        text: '',
        isVisible: false,
        isActive: true,
        setText: vi.fn(),
        setParams: vi.fn(),
        show: vi.fn(),
        hide: vi.fn(),
        enable: vi.fn(),
        disable: vi.fn(),
        showProgress: vi.fn(),
        hideProgress: vi.fn(),
        onClick: vi.fn(),
        offClick: vi.fn(),
      },
      HapticFeedback: { impactOccurred: vi.fn(), notificationOccurred: vi.fn(), selectionChanged: vi.fn() },
      ready: vi.fn(),
      expand: vi.fn(),
      close: vi.fn(),
      isVersionAtLeast: (v: string) => Number(version) >= Number(v),
      setHeaderColor: vi.fn(),
      setBackgroundColor: vi.fn(),
      enableVerticalSwipes: vi.fn(),
      disableVerticalSwipes: vi.fn(),
      openLink: vi.fn(),
      openTelegramLink: vi.fn(),
      requestFullscreen: vi.fn(),
      exitFullscreen: vi.fn(),
      onEvent: vi.fn(),
      offEvent: vi.fn(),
    } satisfies TelegramWebApp;
    vi.stubGlobal('window', { Telegram: { WebApp: wa }, location: { search: '', hash: '' } });
    return wa;
  }

  it('detects Telegram only with initData', () => {
    stubTelegram('8.0', '');
    expect(isInTelegram()).toBe(false);
  });

  it('reads start_param, colorScheme; calls ready/expand', () => {
    const wa = stubTelegram('8.0');
    expect(isInTelegram()).toBe(true);
    expect(getStartParam()).toBe('car_42');
    expect(getColorScheme()).toBe('dark');
    initTelegram({ applyTheme: false, headerColor: 'bg_color' });
    expect(wa.ready).toHaveBeenCalledOnce();
    expect(wa.expand).toHaveBeenCalledOnce();
    expect(wa.setHeaderColor).toHaveBeenCalledWith('bg_color');
  });

  it('fullscreen: просим только на телефоне и с Bot API 8.0+; класс tg-fullscreen — по факту', () => {
    const classes = new Set<string>();
    vi.stubGlobal('document', {
      documentElement: {
        classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)) },
      },
    });
    const phone = stubTelegram('8.0');
    initTelegram({ applyTheme: false, fullscreen: true });
    expect(phone.requestFullscreen).toHaveBeenCalledOnce();
    expect(classes.has('tg-fullscreen')).toBe(false); // ещё не подтверждено Telegram

    // уже во весь экран (например, так настроено в @BotFather) — не просим, класс стоит
    const already = stubTelegram('8.0');
    already.isFullscreen = true;
    initTelegram({ applyTheme: false, fullscreen: true });
    expect(already.requestFullscreen).not.toHaveBeenCalled();
    expect(classes.has('tg-fullscreen')).toBe(true);

    // компьютер / старый клиент / не просили
    const cases = [
      { version: '8.0', platform: 'tdesktop', fullscreen: true },
      { version: '7.10', platform: 'ios', fullscreen: true },
      { version: '8.0', platform: 'ios', fullscreen: false },
    ];
    for (const c of cases) {
      const wa = stubTelegram(c.version, undefined, c.platform);
      initTelegram({ applyTheme: false, fullscreen: c.fullscreen });
      expect(wa.requestFullscreen, JSON.stringify(c)).not.toHaveBeenCalled();
    }
  });

  it('canRequestFullscreen: iOS и Android (в том числе Android X), не компьютер и не веб', () => {
    for (const p of ['ios', 'android', 'android_x']) expect(canRequestFullscreen(p, true)).toBe(true);
    for (const p of ['tdesktop', 'macos', 'weba', 'webk', 'unknown']) expect(canRequestFullscreen(p, true)).toBe(false);
    expect(canRequestFullscreen('ios', false)).toBe(false);
  });

  it('BackButton: show/hide and unsubscribe', () => {
    const wa = stubTelegram('8.0');
    const cb = () => undefined;
    backButton.show();
    const off = backButton.onClick(cb);
    off();
    expect(wa.BackButton.show).toHaveBeenCalledOnce();
    expect(wa.BackButton.onClick).toHaveBeenCalledWith(cb);
    expect(wa.BackButton.offClick).toHaveBeenCalledWith(cb);
  });

  it('respects Bot API versions', () => {
    const wa = stubTelegram('6.0');
    backButton.show(); // 6.1+
    setVerticalSwipes(false); // 7.7+
    haptic.impact(); // 6.1+
    mainButton.show(); // 6.0+
    expect(wa.BackButton.show).not.toHaveBeenCalled();
    expect(wa.disableVerticalSwipes).not.toHaveBeenCalled();
    expect(wa.HapticFeedback.impactOccurred).not.toHaveBeenCalled();
    expect(wa.MainButton.show).toHaveBeenCalledOnce();
  });

  it('lockVerticalSwipes: disabled while any lock is held, enabled after the last release', () => {
    const wa = stubTelegram('8.0');
    const releaseGallery = lockVerticalSwipes();
    const releaseLightbox = lockVerticalSwipes();
    expect(wa.disableVerticalSwipes).toHaveBeenCalledOnce();
    releaseGallery();
    releaseGallery(); // повторное снятие — без эффекта
    expect(wa.enableVerticalSwipes).not.toHaveBeenCalled();
    releaseLightbox();
    expect(wa.enableVerticalSwipes).toHaveBeenCalledOnce();
    // новый цикл снова выключает
    lockVerticalSwipes()();
    expect(wa.disableVerticalSwipes).toHaveBeenCalledTimes(2);
    expect(wa.enableVerticalSwipes).toHaveBeenCalledTimes(2);
  });

  it('openTelegramLink only for t.me links', () => {
    const wa = stubTelegram('8.0');
    openTelegramLink('https://t.me/some_manager');
    expect(wa.openTelegramLink).toHaveBeenCalledWith('https://t.me/some_manager');
  });
});

describe('buildShareUrl', () => {
  it('encodes url and text', () => {
    expect(buildShareUrl('https://x.y/#/car/1', 'Машина')).toBe(
      'https://t.me/share/url?url=https%3A%2F%2Fx.y%2F%23%2Fcar%2F1&text=%D0%9C%D0%B0%D1%88%D0%B8%D0%BD%D0%B0',
    );
  });
});

describe('manager links', () => {
  it('normalizeTelegramUsername accepts @name, name, t.me/name; rejects junk', () => {
    expect(normalizeTelegramUsername('@demo_manager')).toBe('demo_manager');
    expect(normalizeTelegramUsername(' demo_manager ')).toBe('demo_manager');
    expect(normalizeTelegramUsername('https://t.me/demo_manager/')).toBe('demo_manager');
    expect(normalizeTelegramUsername(undefined)).toBeNull();
    expect(normalizeTelegramUsername('')).toBeNull();
    expect(normalizeTelegramUsername('abc')).toBeNull(); // короче 5
    expect(normalizeTelegramUsername('1abcde')).toBeNull();
    expect(normalizeTelegramUsername('demo?text=x')).toBeNull();
    expect(normalizeTelegramUsername('demo/../x')).toBeNull();
  });

  it('buildDirectMessageUrl encodes the draft text', () => {
    expect(buildDirectMessageUrl('demo_manager')).toBe('https://t.me/demo_manager');
    expect(buildDirectMessageUrl('demo_manager', 'Привет & $9 900\nVIN')).toBe(
      'https://t.me/demo_manager?text=%D0%9F%D1%80%D0%B8%D0%B2%D0%B5%D1%82%20%26%20%249%20900%0AVIN',
    );
  });
});
