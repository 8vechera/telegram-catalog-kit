import { describe, expect, it } from 'vitest';
import { buildLeadPayload, localToday, parseContact, sendLead, validateRequest } from './request';

describe('контакт в заявке', () => {
  it('телефон: цифры с +, пробелами, скобками, дефисами', () => {
    expect(parseContact('+995 555 12-34-56')).toEqual({ kind: 'phone', value: '+995555123456' });
    expect(parseContact('(555) 123 456')).toEqual({ kind: 'phone', value: '555123456' });
    expect(parseContact('12345')).toBeNull(); // меньше 7 цифр
    expect(parseContact('+1234567890123456')).toBeNull(); // больше 15
  });

  it('Telegram: @name, name, ссылка t.me', () => {
    expect(parseContact('@tbilisi_flat')).toEqual({ kind: 'telegram', value: '@tbilisi_flat' });
    expect(parseContact('https://t.me/Some_User')).toEqual({ kind: 'telegram', value: '@Some_User' });
    expect(parseContact('@ab')).toBeNull(); // короче 5
    expect(parseContact('привет')).toBeNull();
    expect(parseContact('   ')).toBeNull();
  });
});

describe('проверка заявки', () => {
  const today = '2026-12-07';
  it('контакт обязателен, комментарий и дата — нет', () => {
    expect(validateRequest({ contact: '', comment: '', moveIn: '' }, today)).toEqual({ contact: 'invalid' });
    expect(validateRequest({ contact: '+995555123456', comment: '', moveIn: '' }, today)).toEqual({});
  });

  it('дата заезда — не в прошлом', () => {
    expect(validateRequest({ contact: '@tbilisi_flat', comment: 'x', moveIn: '2026-12-06' }, today)).toEqual({ moveIn: true });
    expect(validateRequest({ contact: '@tbilisi_flat', comment: 'x', moveIn: '2026-12-07' }, today)).toEqual({});
  });

  it('сегодня — по часам устройства', () => {
    expect(localToday(new Date(2026, 11, 7, 23, 59))).toBe('2026-12-07');
  });
});

describe('отправка заявки', () => {
  const today = '2026-12-07';
  const draft = { contact: ' +995 555 12-34-56 ', comment: '  Когда можно посмотреть?  ', moveIn: '2026-12-20' };

  it('WhatsApp — только с телефоном; Telegram — и с @username', () => {
    expect(validateRequest({ ...draft, contact: '@tbilisi_flat' }, today, 'whatsapp')).toEqual({ contact: 'whatsapp' });
    expect(validateRequest({ ...draft, contact: '@tbilisi_flat' }, today, 'telegram')).toEqual({});
    expect(validateRequest(draft, today, 'whatsapp')).toEqual({});
  });

  it('тело запроса: контакт нормализован, комментарий без пробелов по краям', () => {
    expect(buildLeadPayload(753, draft, 'whatsapp', 'ka', 'query_id=1&hash=ab')).toEqual({
      initData: 'query_id=1&hash=ab',
      listingId: 753,
      contact: '+995555123456',
      replyVia: 'whatsapp',
      comment: 'Когда можно посмотреть?',
      moveIn: '2026-12-20',
      lang: 'ka',
    });
  });

  it('ответ функции → результат для формы', async () => {
    const payload = buildLeadPayload(753, draft, 'telegram', 'ru', 'x');
    const reply = (status: number) => (() => Promise.resolve(new Response('{}', { status }))) as typeof fetch;
    expect(await sendLead('https://f/', payload, reply(200))).toBe('ok');
    expect(await sendLead('https://f/', payload, reply(429))).toBe('rate');
    expect(await sendLead('https://f/', payload, reply(401))).toBe('auth');
    expect(await sendLead('https://f/', payload, reply(404))).toBe('listing');
    expect(await sendLead('https://f/', payload, reply(502))).toBe('error');
    const offline = (() => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch;
    expect(await sendLead('https://f/', payload, offline)).toBe('error');
  });
});
