import '../config/loadEnv.js';

const INSECURE_PLACEHOLDERS = new Set([
  'your-secret-key',
  'secret',
  'changeme',
  'jwt-secret',
  'your_jwt_secret',
]);

/**
 * Returns the configured JWT signing/verification secret and fails closed
 * when missing or left as a well-known insecure placeholder.
 */
export const getJwtSecret = () => {
  const secret = String(process.env.JWT_SECRET || '').trim();
  if (!secret || INSECURE_PLACEHOLDERS.has(secret.toLowerCase())) {
    throw new Error('FATAL: JWT_SECRET environment variable is missing or insecure.');
  }
  return secret;
};

/**
 * Resolves JWT lifetime for login sessions: 30d when "Remember me" is enabled, 24h otherwise.
 */
export const resolveSessionExpiresIn = (rememberMe = false) =>
  rememberMe === true ? '30d' : '24h';
