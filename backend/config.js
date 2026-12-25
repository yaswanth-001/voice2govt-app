import path from 'node:path';
import {fileURLToPath} from 'node:url';

const env = process.env;
if (process.argv.includes('--practice')) throw new Error('Practice mode is unavailable on this service.');

function integer(name, fallback, max) {
  const raw = env[name] ?? String(fallback);
  const n = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(n) || n < 1 || n > max) {
    throw new Error('Invalid ' + name);
  }
  return n;
}

export const port = integer('PORT', 4173, 65535);
export const ttl = integer('JWT_TTL_SECONDS', 28800, 86400);
export const secret = env.JWT_SECRET;
if (!secret || secret.trim().length < 32 || secret.startsWith('replace-with-')) {
  throw new Error('Set JWT_SECRET to a private random value of at least 32 characters.');
}
const railwayOrigin = env.RAILWAY_PUBLIC_DOMAIN && 'https://' + env.RAILWAY_PUBLIC_DOMAIN;
export const origin = env.PUBLIC_ORIGIN || railwayOrigin || env.RENDER_EXTERNAL_URL;
if (!origin || !origin.startsWith('https://') || new URL(origin).origin !== origin) {
  throw new Error('Set an HTTPS PUBLIC_ORIGIN without a path or trailing slash.');
}
if (!!env.RECAPTCHA_SITE_KEY !== !!env.RECAPTCHA_SECRET_KEY) {
  throw new Error('Supply both reCAPTCHA keys or leave both unset.');
}
const root = fileURLToPath(new URL('../', import.meta.url));
const volume = env.RAILWAY_VOLUME_MOUNT_PATH;
const storage = env.DATA_DIR || volume;
if (env.RAILWAY_SERVICE_ID && (!volume || path.resolve(volume) !== path.resolve(storage))) {
  throw new Error('Mount a persistent Railway volume and use its mount path for DATA_DIR.');
}
if (!storage || !path.isAbsolute(storage)) throw new Error('An absolute DATA_DIR is required.');
export const dataDirectory = path.resolve(storage);
const relative = path.relative(root, dataDirectory);
if (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) {
  throw new Error('DATA_DIR must be outside the application tree.');
}
