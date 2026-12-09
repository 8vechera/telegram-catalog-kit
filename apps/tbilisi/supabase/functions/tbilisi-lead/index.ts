/**
 * Supabase Edge Function «tbilisi-lead» — заявка на просмотр из Mini App (логика — lead.ts).
 * Выкладка и секреты — scripts/deploy-bot.ts. JWT Supabase не проверяется (`--no-verify-jwt`): у посетителя нет
 * входа в Supabase; вместо него — подпись Telegram (initData), её проверяет lead.ts.
 */
import { configFromEnv, handleLead } from './lead.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): unknown;
};

const config = configFromEnv((name) => Deno.env.get(name));

Deno.serve((req) => handleLead(req, config, { fetch, now: () => Math.floor(Date.now() / 1000) }));
