/**
 * Supabase Edge Function «foxcars-bot» — вебхук бота FoxCars (логика — bot.ts).
 * Выкладка, секрет вебхука и setWebhook — scripts/deploy-bot.ts (`npm run deploy:bot`).
 * JWT Supabase не проверяется (`--no-verify-jwt`): Telegram его не шлёт; вместо него — секрет вебхука.
 */
import { configFromEnv, handleWebhook } from './bot.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): unknown;
};

const config = configFromEnv((name) => Deno.env.get(name));

Deno.serve((req) => handleWebhook(req, config));
