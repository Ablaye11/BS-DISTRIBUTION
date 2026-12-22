import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { Request, Response } from 'express';
import { sanitizeRecord } from './db';

const JWT_SECRET =
  process.env.JWT_SECRET ||
  'bs-alveoles-senegal-jwt-secret-change-in-production-2026';

export interface AuthTokenPayload {
  userId: string;
  email: string;
  name: string;
  role: string;
}

export function signAuthToken(user: any): string {
  const payload: AuthTokenPayload = {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role
  };
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

export function verifyAuthToken(token: string): AuthTokenPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as AuthTokenPayload;
  } catch {
    return null;
  }
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

/**
 * Vérifie le mot de passe contre passwordHash (bcrypt) ou mot de passe initial en clair (migration transparente).
 */
export async function verifyUserPassword(user: any, plainPassword: string): Promise<boolean> {
  if (!user || !plainPassword) return false;
  if (typeof user.passwordHash === 'string' && user.passwordHash.startsWith('$2')) {
    return bcrypt.compare(plainPassword, user.passwordHash);
  }
  if (typeof user.password === 'string') {
    if (user.password.startsWith('$2')) {
      return bcrypt.compare(plainPassword, user.password);
    }
    return plainPassword === user.password;
  }
  return false;
}

export function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader) return null;
  const parts = authHeader.split(' ');
  if (parts.length === 2 && parts[0].toLowerCase() === 'bearer') {
    return parts[1].trim();
  }
  return null;
}

/**
 * Middleware Express : exige un JWT valide.
 */
export function requireAuth(req: Request, res: Response, next: any) {
  const authHeader = (req.headers as any)?.authorization as string | undefined;
  const token = extractBearerToken(authHeader);
  if (!token) {
    return res.status(401).json({ error: 'Authentification requise (token JWT manquant).' });
  }
  const payload = verifyAuthToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Session invalide ou expirée.' });
  }
  (req as any).authUser = payload;
  next();
}

export function safeUser(user: any) {
  return sanitizeRecord('users', user);
}

