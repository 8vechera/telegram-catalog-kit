import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { INIT_DATA_MAX_AGE_S, signInitData, verifyInitData } from './init-data.ts';

const TOKEN = '123456789:fake-token-for-unit-tests-only';
const NOW = 1_765_000_000;
const user = JSON.stringify({ id: 42, first_name: 'Нино', username: 'nino_tb', language_code: 'ka' });

/** Независимый расчёт по докам Telegram — node:crypto, а не Web Crypto из модуля. */
function referenceHash(fields: Record<string, string>, token: string): string {
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const dcs = Object.keys(fields)
    .sort()
    .map((k) => `${k}=${fields[k] ?? ''}`)
    .join('\n');
  return createHmac('sha256', secret).update(dcs).digest('hex');
}

function build(fields: Record<string, string>, hash: string): string {
  return new URLSearchParams({ ...fields, hash }).toString();
}

describe('verifyInitData', () => {
  const fields = { auth_date: String(NOW - 60), query_id: 'AAH-test', user };

  it('принимает данные, подписанные по алгоритму из доков (независимый расчёт)', async () => {
    const res = await verifyInitData(build(fields, referenceHash(fields, TOKEN)), TOKEN, NOW);
    expect(res).toEqual({
      ok: true,
      authDate: NOW - 60,
      user: { id: 42, first_name: 'Нино', last_name: undefined, username: 'nino_tb', language_code: 'ka' },
    });
  });

  it('signInitData даёт то же, что независимый расчёт', async () => {
    const signed = await signInitData(fields, TOKEN);
    expect(new URLSearchParams(signed).get('hash')).toBe(referenceHash(fields, TOKEN));
  });

  it('signature: принимает и «внутри строки проверки» (как в доках), и «без него»', async () => {
    const withSig = { ...fields, signature: 'c2lnbmF0dXJl' };
    expect((await verifyInitData(build(withSig, referenceHash(withSig, TOKEN)), TOKEN, NOW)).ok).toBe(true);
    expect((await verifyInitData(build(withSig, referenceHash(fields, TOKEN)), TOKEN, NOW)).ok).toBe(true);
  });

  it('чужой токен, правка поля, мусор — отказ', async () => {
    const good = build(fields, referenceHash(fields, TOKEN));
    expect(await verifyInitData(good, '987654321:fake-another-bot-token', NOW)).toEqual({ ok: false, reason: 'hash' });
    const tampered = good.replace('nino_tb', 'admin');
    expect(await verifyInitData(tampered, TOKEN, NOW)).toEqual({ ok: false, reason: 'hash' });
    expect(await verifyInitData('', TOKEN, NOW)).toEqual({ ok: false, reason: 'malformed' });
    expect(await verifyInitData('user=1&hash=00', TOKEN, NOW)).toEqual({ ok: false, reason: 'malformed' });
    expect(await verifyInitData(`${good}&user=x`, TOKEN, NOW)).toEqual({ ok: false, reason: 'malformed' });
    expect(await verifyInitData(good, '', NOW)).toEqual({ ok: false, reason: 'malformed' });
  });

  it('устаревшие и «из будущего» данные — отказ; сутки — ещё можно', async () => {
    const at = (authDate: number) => {
      const f = { ...fields, auth_date: String(authDate) };
      return build(f, referenceHash(f, TOKEN));
    };
    expect((await verifyInitData(at(NOW - INIT_DATA_MAX_AGE_S), TOKEN, NOW)).ok).toBe(true);
    expect(await verifyInitData(at(NOW - INIT_DATA_MAX_AGE_S - 1), TOKEN, NOW)).toEqual({ ok: false, reason: 'expired' });
    expect(await verifyInitData(at(NOW + 3600), TOKEN, NOW)).toEqual({ ok: false, reason: 'expired' });
  });

  it('без пользователя или с битым id — отказ даже при верной подписи', async () => {
    for (const u of [undefined, '{"id":0}', '{"id":"42"}', 'not json']) {
      const f: Record<string, string> = { auth_date: String(NOW) };
      if (u !== undefined) f['user'] = u;
      expect(await verifyInitData(build(f, referenceHash(f, TOKEN)), TOKEN, NOW)).toEqual({ ok: false, reason: 'user' });
    }
  });
});
