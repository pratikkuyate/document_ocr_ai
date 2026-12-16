import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import type { Config } from './config';

const COOKIE = 'visitor';
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/**
 * Identifies a browser by a random private cookie, so visitors only see their
 * own documents. There is no login. Returns the owner id to store, which is a
 * hash: reading the database does not reveal a cookie that would give access.
 */
export function identifyVisitor(req: Request, res: Response, config: Config): string {
  const token = readToken(req) ?? randomBytes(32).toString('base64url');
  // Sent every time, so the cookie outlives the newest document.
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    // Secure cookies only work over HTTPS, so they are off for local use.
    secure: config.onVercel,
    path: '/api',
    maxAge: config.retentionHours * 60 * 60 * 1000,
  });
  return createHash('sha256').update(token).digest('hex');
}

function readToken(req: Request): string | undefined {
  for (const pair of (req.headers.cookie ?? '').split(';')) {
    const [name, value] = pair.trim().split('=', 2);
    if (name === COOKIE && value !== undefined && TOKEN.test(value)) return value;
  }
  return undefined;
}
