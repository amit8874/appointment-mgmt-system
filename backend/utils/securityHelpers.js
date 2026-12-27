import crypto from 'crypto';

/**
 * Escape special RegExp characters before passing user strings to new RegExp(...).
 */
export const escapeRegex = (value = '') =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Escape HTML special characters before interpolating user/DB text into HTML emails or PDFs.
 */
export const escapeHtml = (value = '') =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/**
 * Sets standard HTTP security headers without external dependencies.
 */
export const securityHeaders = (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self)');
  res.setHeader('Content-Security-Policy', "object-src 'none'; base-uri 'self'; frame-ancestors 'self'");
  if ((process.env.NODE_ENV || '').toLowerCase() === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
};

/**
 * Recursively strips MongoDB query operators ($-prefixed keys and dotted keys)
 * from untrusted request payloads to mitigate NoSQL injection.
 */
const sanitizeObjectInPlace = (value) => {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      value[i] = sanitizeObjectInPlace(value[i]);
    }
    return value;
  }
  if (value instanceof Date || Buffer.isBuffer(value)) {
    return value;
  }
  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete value[key];
      continue;
    }
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      delete value[key];
      continue;
    }
    value[key] = sanitizeObjectInPlace(value[key]);
  }
  return value;
};

export const sanitizeMongoOperators = (req, res, next) => {
  if (req.body && typeof req.body === 'object') sanitizeObjectInPlace(req.body);
  if (req.query && typeof req.query === 'object') sanitizeObjectInPlace(req.query);
  if (req.params && typeof req.params === 'object') sanitizeObjectInPlace(req.params);
  next();
};

/**
 * Lightweight sliding-window in-memory rate limiter for Express routes.
 */
export const createRateLimiter = ({
  windowMs = 60 * 1000,
  max = 30,
  keyPrefix = 'rl',
  message = 'Too many requests. Please wait a moment and try again.',
  keyGenerator = null,
} = {}) => {
  const hits = new Map();
  let lastCleanup = Date.now();

  return (req, res, next) => {
    const now = Date.now();
    if (now - lastCleanup > windowMs) {
      for (const [k, entry] of hits.entries()) {
        if (entry.resetAt <= now) hits.delete(k);
      }
      lastCleanup = now;
    }

    const rawIp =
      req.ip ||
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : '') ||
      req.socket?.remoteAddress ||
      'unknown';
    const identity = typeof keyGenerator === 'function' ? keyGenerator(req, rawIp) : rawIp;
    const key = `${keyPrefix}:${identity}`;

    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
    }
    entry.count += 1;
    hits.set(key, entry);

    const remaining = Math.max(0, max - entry.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (entry.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        message,
        retryAfterSeconds: retryAfterSec,
      });
    }

    return next();
  };
};

/**
 * Constant-time hex/string comparison helper.
 */
export const safeTimingCompare = (a, b) => {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

/**
 * Validates file buffer magic bytes against safe image/PDF formats (excludes SVG/HTML).
 */
export const validateSafeImageOrPdfBuffer = (buffer, declaredMime = '') => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
    return { valid: false, reason: 'Empty or invalid file buffer.' };
  }
  const mime = String(declaredMime || '').toLowerCase().split(';')[0].trim();
  if (mime === 'image/svg+xml' || mime.includes('svg') || mime.includes('html')) {
    return { valid: false, reason: 'SVG and HTML uploads are not permitted.' };
  }

  const isPdf = buffer.slice(0, 5).toString('ascii') === '%PDF-';
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isGif =
    buffer.length >= 6 &&
    (buffer.slice(0, 6).toString('ascii') === 'GIF87a' ||
      buffer.slice(0, 6).toString('ascii') === 'GIF89a');
  const isWebp =
    buffer.length >= 12 &&
    buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
    buffer.slice(8, 12).toString('ascii') === 'WEBP';

  if (mime === 'application/pdf') {
    return isPdf
      ? { valid: true, detectedMime: 'application/pdf' }
      : { valid: false, reason: 'File contents do not match a valid PDF document.' };
  }

  if (isJpeg) return { valid: true, detectedMime: 'image/jpeg' };
  if (isPng) return { valid: true, detectedMime: 'image/png' };
  if (isWebp) return { valid: true, detectedMime: 'image/webp' };
  if (isGif) return { valid: true, detectedMime: 'image/gif' };
  if (isPdf && !mime) return { valid: true, detectedMime: 'application/pdf' };

  return { valid: false, reason: 'Only valid JPEG, PNG, WebP, GIF images or PDF files are allowed.' };
};

/**
 * Checks whether an origin string is an exact safe localhost URL (prevents http://localhost.evil.com).
 */
export const isExactLocalhostOrigin = (origin) => {
  if (!origin || typeof origin !== 'string') return false;
  try {
    const parsed = new URL(origin);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    );
  } catch {
    return false;
  }
};

/**
 * Validates that a URL targets a public HTTP(S) host and is not pointing at
 * loopback, private RFC1918 networks, link-local metadata endpoints, or local hostnames.
 */
export const isSafePublicUrl = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }

    const hostname = (parsed.hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
    if (!hostname) return false;

    if (
      hostname === 'localhost' ||
      hostname === '::1' ||
      hostname === '0.0.0.0' ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal')
    ) {
      return false;
    }

    // Block single-integer / hex / octal IPv4 forms (e.g., 2130706433, 0x7f000001)
    if (/^(0x[0-9a-f]+|\d+)$/i.test(hostname)) {
      return false;
    }

    // Block private IPv4 ranges & metadata IPs
    const ipv4Match = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4Match) {
      const octets = ipv4Match.slice(1).map(Number);
      if (octets.some((o) => Number.isNaN(o) || o < 0 || o > 255)) return false;
      const [a, b] = octets;
      if (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 100 && b >= 64 && b <= 127)
      ) {
        return false;
      }
    }

    // Block IPv6 loopback, unique local (fc00::/7), and link-local (fe80::/10)
    if (
      hostname.includes(':') &&
      (hostname === '::' ||
        hostname === '::1' ||
        hostname.startsWith('fc') ||
        hostname.startsWith('fd') ||
        hostname.startsWith('fe8') ||
        hostname.startsWith('fe9') ||
        hostname.startsWith('fea') ||
        hostname.startsWith('feb') ||
        hostname.startsWith('::ffff:'))
    ) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
};

/**
 * Sanitizes rich-text HTML (clinical notes, emails, PDF templates) by stripping executable elements,
 * style/script blocks, event handler attributes, dangerous URI schemes, and unsafe CSS expressions.
 */
export const sanitizeRichHtml = (html = '') => {
  return String(html ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\s*(script|style|iframe|object|embed|svg|math|form|input|button|textarea|select|base|meta|link|frame|frameset|applet|template|video|audio|source)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|style|iframe|object|embed|svg|math|form|input|button|textarea|select|base|meta|link|frame|frameset|applet|template|video|audio|source)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\b(srcdoc|formaction|xlink:href)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\b(href|src|action|poster)\s*=\s*(?:"\s*(?:javascript|vbscript|data:(?!image\/(?:png|jpeg|jpg|webp|gif);base64,))[^"]*"|'\s*(?:javascript|vbscript|data:(?!image\/(?:png|jpeg|jpg|webp|gif);base64,))[^']*'|[^\s>]*?(?:javascript|vbscript):[^\s>]*)/gi, '$1="#"')
    .replace(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (match, dq, sq) => {
      const rawStyle = dq !== undefined ? dq : sq;
      const cleaned = rawStyle
        .replace(/expression\s*\(/gi, 'blocked(')
        .replace(/behavior\s*:/gi, 'blocked:')
        .replace(/-moz-binding\s*:/gi, 'blocked:')
        .replace(/url\s*\(\s*['"]?\s*(?:javascript|vbscript|data:text\/html|data:image\/svg\+xml)/gi, 'url(#blocked');
      const quote = dq !== undefined ? '"' : "'";
      return `style=${quote}${cleaned}${quote}`;
    });
};

/**
 * Validates and restricts stored signature data/image URLs to raster data URIs or safe HTTP(S) URLs.
 */
export const sanitizeSignatureUrl = (rawUrl = '') => {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) return '';
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^https?:\/\/[^\s"'<>]+$/i.test(trimmed)) {
    return trimmed;
  }
  return '';
};

/**
 * Strips executable HTML elements, event handler attributes, and unsafe URI schemes
 * from rich-text markup before rendering inside headless PDF generators or emails.
 */
export const sanitizePdfHtml = sanitizeRichHtml;

/**
 * Extracts only explicitly permitted keys from untrusted request payloads (prevents mass assignment).
 */
export const pickAllowedFields = (source, allowedKeys = []) => {
  const result = {};
  if (!source || typeof source !== 'object') return result;
  const allowSet = allowedKeys instanceof Set ? allowedKeys : new Set(allowedKeys);
  for (const key of allowSet) {
    if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
      result[key] = source[key];
    }
  }
  return result;
};

const SAFE_IMAGE_MIME_SET = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const SPREADSHEET_MIME_SET = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'application/csv',
  'text/plain',
  'application/octet-stream',
]);

const SPREADSHEET_EXT_RE = /\.(xlsx|xls|csv)$/i;

/**
 * Validates multer file metadata for safe raster image (and optional PDF) uploads, blocking SVG/HTML.
 */
export const isAllowedSafeImageFile = (file, { allowPdf = false } = {}) => {
  if (!file) return false;
  const mime = String(file.mimetype || '').toLowerCase().split(';')[0].trim();
  if (SAFE_IMAGE_MIME_SET.has(mime)) return true;
  if (allowPdf && mime === 'application/pdf') return true;
  return false;
};

/**
 * Validates multer file metadata for spreadsheet bulk uploads (.xlsx, .xls, .csv).
 */
export const isAllowedSpreadsheetFile = (file) => {
  if (!file) return false;
  const mime = String(file.mimetype || '').toLowerCase().split(';')[0].trim();
  const original = String(file.originalname || '').trim();
  if (!SPREADSHEET_EXT_RE.test(original)) return false;
  return !mime || SPREADSHEET_MIME_SET.has(mime);
};
