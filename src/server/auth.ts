import fs from 'fs';
import path from 'path';
import type { Request, Response, NextFunction } from 'express';
import { getApps, getApp, initializeApp, App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export interface AuthenticatedUser {
  uid: string;
  email?: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}

export type TokenVerifier = (idToken: string) => Promise<AuthenticatedUser>;

interface FirebaseAppletConfig {
  projectId?: string;
}

let cachedAdminApp: App | null = null;
let cachedConfigError: string | null = null;

function loadFirebaseProjectId(): string | null {
  if (process.env.FIREBASE_PROJECT_ID?.trim()) {
    return process.env.FIREBASE_PROJECT_ID.trim();
  }

  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    cachedConfigError = 'firebase-applet-config.json not found on server.';
    return null;
  }

  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseAppletConfig;
    const projectId = parsed.projectId?.trim();
    if (!projectId || projectId === 'remixed-project-id' || projectId.includes('placeholder')) {
      cachedConfigError = 'Firebase projectId is not configured.';
      return null;
    }
    return projectId;
  } catch (err) {
    cachedConfigError = `Failed to read firebase-applet-config.json: ${err instanceof Error ? err.message : String(err)}`;
    return null;
  }
}

function getOrInitAdminApp(): App | null {
  if (cachedAdminApp) return cachedAdminApp;

  const projectId = loadFirebaseProjectId();
  if (!projectId) return null;

  cachedAdminApp = getApps().length === 0 ? initializeApp({ projectId }) : getApp();
  return cachedAdminApp;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<AuthenticatedUser> {
  const app = getOrInitAdminApp();
  if (!app) {
    const err = new Error(cachedConfigError || 'Firebase auth configuration unavailable.');
    (err as any).code = 'AUTH_CONFIG_UNAVAILABLE';
    throw err;
  }

  const decoded = await getAuth(app).verifyIdToken(idToken);
  return {
    uid: decoded.uid,
    email: decoded.email,
  };
}

function isTokenRejectionError(err: unknown): boolean {
  const code = (err as any)?.code ? String((err as any).code) : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  return (
    code.startsWith('auth/id-token') ||
    code === 'auth/argument-error' ||
    code === 'auth/invalid-id-token' ||
    code === 'auth/expired-id-token' ||
    msg.includes('firebase id token') ||
    msg.includes('token expired') ||
    msg.includes('signature') ||
    msg.includes('audience') ||
    msg.includes('issuer')
  );
}

/**
 * Express middleware enforcing valid Firebase ID tokens on protected API routes.
 */
export function createRequireFirebaseAuth(verifier: TokenVerifier = verifyFirebaseIdToken) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Authentication required. Please sign in to continue.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }

    const token = authHeader.slice(7).trim();
    if (!token || token.length > 8192) {
      res.status(401).json({
        error: 'Invalid authentication token format.',
        code: 'AUTH_INVALID',
      });
      return;
    }

    try {
      const user = await verifier(token);
      if (!user || !user.uid) {
        res.status(401).json({
          error: 'Authentication failed: invalid user identity.',
          code: 'AUTH_INVALID',
        });
        return;
      }
      req.authUser = user;
      next();
    } catch (err) {
      const code = (err as any)?.code;
      if (code === 'AUTH_CONFIG_UNAVAILABLE') {
        res.status(503).json({
          error: 'Server authentication configuration is unavailable.',
          code: 'AUTH_UNAVAILABLE',
        });
        return;
      }

      if (isTokenRejectionError(err)) {
        res.status(401).json({
          error: 'Invalid or expired session. Please sign in again.',
          code: 'AUTH_INVALID',
        });
        return;
      }

      console.warn('[Auth] Token verification failure:', err instanceof Error ? err.message : String(err));
      res.status(503).json({
        error: 'Unable to verify authentication session right now. Please retry.',
        code: 'AUTH_UNAVAILABLE',
      });
    }
  };
}

export const requireFirebaseAuth = createRequireFirebaseAuth();
