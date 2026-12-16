import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure backend .env is loaded reliably regardless of working directory
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();

const DEFAULT_RATE_COOLDOWN_MS = Number(process.env.GEMINI_KEY_COOLDOWN_MS) || 5 * 60 * 1000; // 5 minutes
const DEFAULT_EXHAUSTED_COOLDOWN_MS = Number(process.env.GEMINI_EXHAUSTED_COOLDOWN_MS) || 30 * 60 * 1000; // 30 minutes

const PLACEHOLDER_PATTERNS = ['your_gemini_api_key', 'your-api-key', 'placeholder', 'dummy'];

const maskKey = (key) => {
  if (!key || key.length < 8) return '***';
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
};

const isValidCandidateKey = (raw) => {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  return !PLACEHOLDER_PATTERNS.some((p) => lower.includes(p));
};

/**
 * Reads all configured Gemini API keys from environment variables:
 * - GEMINI_API_KEYS (comma, semicolon, or newline separated)
 * - GEMINI_API_KEY, GEMINI_API_KEY_1, GEMINI_API_KEY_2, ..., GEMINI_API_KEY_N
 */
export const loadGeminiApiKeys = () => {
  const ordered = [];
  const seen = new Set();

  const pushKey = (raw) => {
    if (!isValidCandidateKey(raw)) return;
    const trimmed = raw.trim();
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      ordered.push(trimmed);
    }
  };

  if (process.env.GEMINI_API_KEYS) {
    process.env.GEMINI_API_KEYS
      .split(/[\s,;]+/)
      .forEach(pushKey);
  }

  pushKey(process.env.GEMINI_API_KEY);
  pushKey(process.env.GEMINI_API_KEY_1);

  // Collect any numbered GEMINI_API_KEY_2, GEMINI_API_KEY_3, ... in numeric order
  const numberedEntries = Object.keys(process.env)
    .map((envName) => {
      const match = /^GEMINI_API_KEY_(\d+)$/.exec(envName);
      return match ? { envName, num: parseInt(match[1], 10) } : null;
    })
    .filter((entry) => entry && entry.num >= 2)
    .sort((a, b) => a.num - b.num);

  for (const entry of numberedEntries) {
    pushKey(process.env[entry.envName]);
  }

  return ordered;
};

// Runtime key pool state: Map<key, { cooldownUntil, lastError, failureCount }>
const keyHealthMap = new Map();
let activeKeyIndex = 0;

const syncKeyHealth = (keys) => {
  const keySet = new Set(keys);
  for (const existingKey of keyHealthMap.keys()) {
    if (!keySet.has(existingKey)) {
      keyHealthMap.delete(existingKey);
    }
  }
  for (const k of keys) {
    if (!keyHealthMap.has(k)) {
      keyHealthMap.set(k, {
        cooldownUntil: 0,
        lastError: '',
        failureCount: 0,
      });
    }
  }
  if (keys.length === 0) {
    activeKeyIndex = 0;
  } else if (activeKeyIndex >= keys.length) {
    activeKeyIndex = 0;
  }
};

/**
 * Determines whether an error or WebSocket close reason indicates quota/credit/rate-limit/key failure
 * where switching to another Gemini API key can recover the session.
 */
export const isGeminiFailoverError = (errOrReason) => {
  if (!errOrReason) return false;
  const code = Number(errOrReason?.status || errOrReason?.code || 0);

  const text = String(
    errOrReason?.message ||
    errOrReason?.reason ||
    (typeof errOrReason === 'string' ? errOrReason : '')
  ).toLowerCase();

  // Normal lifecycle / client-side closes (e.g. Gemini Live's 120s idle timeout sends WS 1008
  // with "Session closed due to client inactivity.") must NEVER mark an API key as failed.
  const nonFailoverReasons = [
    'inactivity',
    'client inactivity',
    'session closed due to client',
    'idle',
    'normal closure',
    'invalid_argument',
    'invalid argument',
    'malformed',
    'unsupported',
    'not_found',
    'not found',
  ];
  if (nonFailoverReasons.some((reason) => text.includes(reason))) {
    return false;
  }

  const keywords = [
    'resource_exhausted',
    'resource exhausted',
    'quota',
    'rate limit',
    'rate_limit',
    'too many requests',
    'exceeded',
    'billing',
    'credit',
    'payment',
    'insufficient',
    'api key not valid',
    'api_key_invalid',
    'invalid api key',
    'key expired',
    'api key expired',
    'revoked',
    'permission_denied',
    'permission denied',
    'unauthorized',
    'unauthenticated',
    'forbidden',
    'suspended',
    'exhausted',
    'limit reached',
    '429',
  ];

  if (keywords.some((kw) => text.includes(kw))) return true;

  if ([401, 402, 403, 429, 1013].includes(code)) return true;

  // WebSocket 1008 (POLICY_VIOLATION) is used by Gemini Live for both key/policy errors and
  // non-key closes; only fail over on 1008 if it matched a failover keyword above.
  return false;
};

/**
 * Marks a key as temporarily on cooldown / exhausted and advances activeKeyIndex to the next key.
 */
export const markGeminiKeyFailed = (apiKey, reason = '') => {
  const keys = loadGeminiApiKeys();
  syncKeyHealth(keys);
  const idx = keys.indexOf(apiKey);
  if (idx === -1) return;

  const lower = String(reason || '').toLowerCase();
  const isHardAuthOrBilling =
    lower.includes('api key not valid') ||
    lower.includes('api_key_invalid') ||
    lower.includes('billing') ||
    lower.includes('credit') ||
    lower.includes('suspended') ||
    lower.includes('permission_denied') ||
    lower.includes('permission denied');

  const cooldownMs = isHardAuthOrBilling ? DEFAULT_EXHAUSTED_COOLDOWN_MS : DEFAULT_RATE_COOLDOWN_MS;
  const state = keyHealthMap.get(apiKey) || { cooldownUntil: 0, lastError: '', failureCount: 0 };
  state.cooldownUntil = Date.now() + cooldownMs;
  state.lastError = String(reason || 'Quota or key error');
  state.failureCount += 1;
  keyHealthMap.set(apiKey, state);

  // Advance pointer so subsequent requests immediately use the next key (wrapping back to Key 1)
  if (keys.length > 1 && activeKeyIndex === idx) {
    activeKeyIndex = (idx + 1) % keys.length;
  }

  console.warn(
    `[GeminiKeyPool] Key #${idx + 1} (${maskKey(apiKey)}) marked unavailable for ${Math.round(cooldownMs / 1000)}s: ${state.lastError}`
  );
};

/**
 * Marks a key as healthy (e.g., on successful connection).
 */
export const markGeminiKeyHealthy = (apiKey) => {
  const keys = loadGeminiApiKeys();
  syncKeyHealth(keys);
  const idx = keys.indexOf(apiKey);
  if (idx === -1) return;

  activeKeyIndex = idx;
  keyHealthMap.set(apiKey, {
    cooldownUntil: 0,
    lastError: '',
    failureCount: 0,
  });
};

/**
 * Returns candidate keys ordered cleanly:
 * 1) Healthy keys starting from activeKeyIndex (wrapping around Key 1 -> Key 2 -> Key 3 -> Key 1).
 * 2) Cooldown keys ordered by earliest cooldownUntil (only if all keys are currently cooling down),
 *    excluding any keys in `excludeKeys`.
 */
export const getOrderedGeminiCandidateKeys = (excludeKeys = new Set()) => {
  const keys = loadGeminiApiKeys();
  syncKeyHealth(keys);
  if (keys.length === 0) return [];

  const now = Date.now();
  const rotated = [];
  for (let offset = 0; offset < keys.length; offset++) {
    const idx = (activeKeyIndex + offset) % keys.length;
    const key = keys[idx];
    if (excludeKeys.has(key)) continue;
    const health = keyHealthMap.get(key) || { cooldownUntil: 0 };
    rotated.push({
      key,
      index: idx,
      label: `Key #${idx + 1} (${maskKey(key)})`,
      isHealthy: health.cooldownUntil <= now,
      cooldownUntil: health.cooldownUntil || 0,
    });
  }

  const healthy = rotated.filter((item) => item.isHealthy);
  const cooling = rotated
    .filter((item) => !item.isHealthy)
    .sort((a, b) => a.cooldownUntil - b.cooldownUntil);

  return [...healthy, ...cooling];
};

export const getGeminiPoolStatus = () => {
  const keys = loadGeminiApiKeys();
  syncKeyHealth(keys);
  const now = Date.now();
  return keys.map((key, idx) => {
    const health = keyHealthMap.get(key) || { cooldownUntil: 0, lastError: '', failureCount: 0 };
    return {
      index: idx + 1,
      maskedKey: maskKey(key),
      active: idx === activeKeyIndex,
      healthy: health.cooldownUntil <= now,
      cooldownRemainingSec: Math.max(0, Math.ceil((health.cooldownUntil - now) / 1000)),
      lastError: health.lastError || null,
      failureCount: health.failureCount || 0,
    };
  });
};
