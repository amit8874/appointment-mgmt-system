const ALLOWED_TAGS = new Set([
  'a',
  'b',
  'blockquote',
  'br',
  'code',
  'div',
  'em',
  'font',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'img',
  'li',
  'ol',
  'p',
  'pre',
  's',
  'small',
  'span',
  'strong',
  'sub',
  'sup',
  'table',
  'tbody',
  'td',
  'th',
  'thead',
  'tr',
  'u',
  'ul',
]);

const DROP_WITH_CONTENT_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'noscript',
  'template',
  'applet',
  'frame',
  'frameset',
]);

const SAFE_ATTRS = new Set([
  'align',
  'alt',
  'border',
  'cellpadding',
  'cellspacing',
  'class',
  'color',
  'colspan',
  'height',
  'href',
  'rel',
  'rowspan',
  'src',
  'style',
  'target',
  'title',
  'width',
]);

const RASTER_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;

/**
 * Escapes untrusted plain text before interpolating into HTML strings or print popups.
 */
export const escapeHtml = (value = '') =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const stripControlChars = (str = '') => {
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      out += str[i];
    }
  }
  return out;
};

/**
 * Validates href / img src URLs and strips executable URI schemes (javascript:, vbscript:, SVG data URIs).
 */
export const sanitizeSafeUrl = (rawUrl = '', { allowDataImage = false } = {}) => {
  const trimmed = stripControlChars(String(rawUrl ?? '')).trim();
  if (!trimmed) return '';
  if (allowDataImage && RASTER_DATA_IMAGE_RE.test(trimmed)) {
    return trimmed;
  }
  if (/^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(trimmed)) {
    return trimmed;
  }
  return '';
};

const sanitizeInlineStyle = (styleText = '') => {
  const cleaned = String(styleText || '')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/behavior\s*:[^;]+;?/gi, '')
    .replace(/-moz-binding\s*:[^;]+;?/gi, '')
    .replace(/url\s*\([^)]*\)/gi, '')
    .trim();
  return cleaned;
};

const sanitizeDomNode = (node, doc) => {
  if (!node) return null;
  if (node.nodeType === 3) {
    return doc.createTextNode(node.nodeValue || '');
  }
  if (node.nodeType !== 1) {
    return null;
  }

  const tag = node.tagName.toLowerCase();
  if (DROP_WITH_CONTENT_TAGS.has(tag)) {
    return null;
  }

  if (!ALLOWED_TAGS.has(tag)) {
    // Unwrap unrecognized container tags (like arbitrary custom tags) safely as plain fragment
    const frag = doc.createDocumentFragment();
    Array.from(node.childNodes).forEach((child) => {
      const cleanChild = sanitizeDomNode(child, doc);
      if (cleanChild) frag.appendChild(cleanChild);
    });
    return frag;
  }

  const cleanEl = doc.createElement(tag);
  for (const attr of Array.from(node.attributes)) {
    const attrName = attr.name.toLowerCase();
    if (attrName.startsWith('on') || !SAFE_ATTRS.has(attrName)) {
      continue;
    }

    if (attrName === 'href') {
      const safeHref = sanitizeSafeUrl(attr.value, { allowDataImage: false });
      if (safeHref) {
        cleanEl.setAttribute('href', safeHref);
      }
      continue;
    }

    if (attrName === 'src') {
      if (tag !== 'img') continue;
      const safeSrc = sanitizeSafeUrl(attr.value, { allowDataImage: true });
      if (safeSrc) {
        cleanEl.setAttribute('src', safeSrc);
      }
      continue;
    }

    if (attrName === 'style') {
      const safeStyle = sanitizeInlineStyle(attr.value);
      if (safeStyle) {
        cleanEl.setAttribute('style', safeStyle);
      }
      continue;
    }

    if (attrName === 'target') {
      if (tag === 'a' && attr.value === '_blank') {
        cleanEl.setAttribute('target', '_blank');
        cleanEl.setAttribute('rel', 'noopener noreferrer');
      }
      continue;
    }

    cleanEl.setAttribute(attrName, attr.value);
  }

  if (tag === 'a' && cleanEl.getAttribute('href') && !cleanEl.getAttribute('rel')) {
    cleanEl.setAttribute('rel', 'noopener noreferrer');
  }

  Array.from(node.childNodes).forEach((child) => {
    const cleanChild = sanitizeDomNode(child, doc);
    if (cleanChild) cleanEl.appendChild(cleanChild);
  });

  return cleanEl;
};

/**
 * Sanitizes rich-text HTML using an inert DOMParser allowlist walk before rendering or saving.
 */
export const sanitizeRichHtml = (html = '') => {
  if (!html || typeof html !== 'string') return '';
  if (typeof DOMParser === 'undefined') {
    return escapeHtml(html);
  }

  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const outDoc = document.implementation.createHTMLDocument('');
  const wrapper = outDoc.createElement('div');

  Array.from(parsed.body.childNodes).forEach((child) => {
    const clean = sanitizeDomNode(child, outDoc);
    if (clean) wrapper.appendChild(clean);
  });

  return wrapper.innerHTML;
};

/**
 * Safely extracts plain text from HTML without triggering live DOM image loads or inline handlers.
 */
export const extractPlainTextFromHtml = (html = '') => {
  if (!html || typeof html !== 'string') return '';
  if (typeof DOMParser === 'undefined') {
    return String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  return (parsed.body.textContent || '').trim();
};
