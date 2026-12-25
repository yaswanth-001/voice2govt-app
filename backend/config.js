import 'dotenv/config';

const env = process.env;

if (process.argv.includes('--practice')) {
  throw new Error('Practice mode is unavailable on this service.');
}

function integer(name, fallback, max) {
  const raw = env[name] ?? String(fallback);
  const n = Number(raw);

  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(n) || n < 1 || n > max) {
    throw new Error('Invalid ' + name);
  }

  return n;
}

export const port = integer('PORT', 4174, 65535);
export const ttl = integer('JWT_TTL_SECONDS', 28800, 86400);
export const secret = env.JWT_SECRET;
export const databaseUrl = env.DATABASE_URL;

if (!secret || secret.trim().length < 32 || secret.startsWith('replace-with-')) {
  throw new Error('Set a valid JWT_SECRET.');
}

if (!databaseUrl) {
  throw new Error('DATABASE_URL is required.');
}

export const origin =
  env.PUBLIC_ORIGIN ||
  env.RENDER_EXTERNAL_URL ||
  'http://localhost:' + port;

const parsedOrigin = new URL(origin);

const localDevelopment =
  env.NODE_ENV !== 'production' &&
  parsedOrigin.protocol === 'http:' &&
  ['localhost', '127.0.0.1'].includes(parsedOrigin.hostname);

if (
  parsedOrigin.origin !== origin ||
  (parsedOrigin.protocol !== 'https:' && !localDevelopment)
) {
  throw new Error('Invalid PUBLIC_ORIGIN.');
}

if (!!env.RECAPTCHA_SITE_KEY !== !!env.RECAPTCHA_SECRET_KEY) {
  throw new Error('Supply both reCAPTCHA keys or leave both unset.');
}