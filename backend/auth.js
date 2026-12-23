import {secret as jwtSecret, ttl} from './config.js';
export const cookieName='__Host-voice2govt';
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function decode(value) {
  return JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
}

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derivedKey = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

export function verifyPassword(password, storedHash) {
  if(typeof password!=='string'||password.length>128)return false;
  const [salt, key] = String(storedHash).split(':');
  if (!salt || !key) return false;
  try {
    const storedKey = Buffer.from(key, 'hex');
    const derivedKey = scryptSync(String(password || ''), salt, 64);
    return storedKey.length === derivedKey.length && timingSafeEqual(derivedKey, storedKey);
  } catch {
    return false;
  }
}

export function createSession(userId, version = 0) {
  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const payload = encode({
    sub: String(userId),
    iat: now,
    exp: now + ttl,
    version,
    jti: randomBytes(18).toString('hex')
  });
  const signature = createHmac('sha256', jwtSecret).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${signature}`;
}

export function removeSession(db, token) {
  const claims = sessionClaims(token, db);
  if (!claims) return;
  const revoked = db.revoked ??= {};
  for (const [key, exp] of Object.entries(revoked)) {
    if (exp <= Date.now() / 1000) delete revoked[key];
  }
  revoked[claims.jti] = claims.exp;
}

function sessionClaims(token, db) {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const [header, payload, signature] = parts;
    const expected = createHmac('sha256', jwtSecret).update(`${header}.${payload}`).digest('base64url');
    const signatureBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expected);
    if (signatureBuffer.length !== expectedBuffer.length || !timingSafeEqual(signatureBuffer, expectedBuffer)) return null;
    const claims = decode(payload);
    if (!claims.sub || !claims.exp || claims.exp <= Math.floor(Date.now() / 1000)) return null;
    if (!claims.jti || db.revoked?.[claims.jti]) return null;
    const account = db.users.find(u=>u.id===claims.sub && u.active);
    if (!account || claims.version !== (account.sessionVersion ?? 0)) return null;
    return claims;
  } catch {
    return null;
  }
}

export function getSessionUserId(token, db) {
  return sessionClaims(token, db)?.sub;
}

export function safeUser(user) {
  if (!user) return null;
  const { passwordHash, inviteHash, sessionVersion, ...publicUser } = user;
  return publicUser;
}

export function sessionCookie(token) {
  return `${cookieName}=${token}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=${token ? ttl : 0}`;
}

export function getToken(request) {
  const cookies = request.headers.cookie || '';
  const cookieToken = cookies.split(';').map((part) => part.trim()).find((part) => part.startsWith(cookieName+'='))?.split('=')[1];
  const bearer = request.headers.authorization?.startsWith('Bearer ') ? request.headers.authorization.slice(7).trim() : null;
  return cookieToken || bearer;
}

export function createRequestId(request) {
  return createHash('sha256').update(`${request.method}:${request.url}:${Date.now()}`).digest('hex').slice(0, 12);
}
