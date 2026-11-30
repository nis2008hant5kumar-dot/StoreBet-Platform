const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'h1',
  'h2',
  'h3',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'del',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'code',
  'hr',
  'a',
  'div',
  'span',
]);

const BLOCK_ALIGN_TAGS = new Set([
  'p',
  'div',
  'h1',
  'h2',
  'h3',
  'blockquote',
  'li',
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
  'form',
  'input',
  'textarea',
  'button',
  'select',
  'link',
  'meta',
  'img',
]);

const ALLOWED_ALIGNMENTS = new Set(['left', 'center', 'right']);

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Validates and normalizes an external web URL.
 * Allows ONLY http: and https: protocols. Rejects javascript:, data:, vbscript:, file:, etc.
 */
export function sanitizeWebUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Block ASCII control characters or whitespace tricks inside schemes
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return null;

  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const candidate = hasExplicitScheme ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || parsed.hostname.includes('..')) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isValidWebUrl(raw: string | null | undefined): boolean {
  return sanitizeWebUrl(raw) !== null;
}

function sanitizeNode(node: Node, doc: Document): Node | null {
  if (node.nodeType === 3) {
    // Text node
    return doc.createTextNode(node.textContent || '');
  }

  if (node.nodeType !== 1) {
    return null;
  }

  const el = node as Element;
  const tag = el.tagName.toLowerCase();

  if (DROP_WITH_CONTENT_TAGS.has(tag)) {
    return null;
  }

  if (!ALLOWED_TAGS.has(tag)) {
    // Unwrap disallowed container tags while preserving sanitized child text/elements
    const fragment = doc.createDocumentFragment();
    for (const child of Array.from(el.childNodes)) {
      const cleanChild = sanitizeNode(child, doc);
      if (cleanChild) fragment.appendChild(cleanChild);
    }
    return fragment;
  }

  if (tag === 'a') {
    const safeHref = sanitizeWebUrl(el.getAttribute('href'));
    if (!safeHref) {
      const fragment = doc.createDocumentFragment();
      for (const child of Array.from(el.childNodes)) {
        const cleanChild = sanitizeNode(child, doc);
        if (cleanChild) fragment.appendChild(cleanChild);
      }
      return fragment;
    }
    const anchor = doc.createElement('a');
    anchor.setAttribute('href', safeHref);
    anchor.setAttribute('target', '_blank');
    anchor.setAttribute('rel', 'noopener noreferrer');
    for (const child of Array.from(el.childNodes)) {
      const cleanChild = sanitizeNode(child, doc);
      if (cleanChild) anchor.appendChild(cleanChild);
    }
    return anchor;
  }

  const cleanEl = doc.createElement(tag);

  if (BLOCK_ALIGN_TAGS.has(tag)) {
    const rawAlign =
      el.getAttribute('align')?.toLowerCase() ||
      (() => {
        const style = el.getAttribute('style') || '';
        const match = style.match(/text-align\s*:\s*(left|center|right)/i);
        return match ? match[1].toLowerCase() : '';
      })();
    if (rawAlign && ALLOWED_ALIGNMENTS.has(rawAlign)) {
      cleanEl.setAttribute('style', `text-align: ${rawAlign}`);
    }
  }

  for (const child of Array.from(el.childNodes)) {
    const cleanChild = sanitizeNode(child, doc);
    if (cleanChild) cleanEl.appendChild(cleanChild);
  }

  return cleanEl;
}

/**
 * Strictly sanitizes rich HTML using an allowlist DOM walker.
 */
export function sanitizeRichHtml(dirtyHtml: string): string {
  if (!dirtyHtml || typeof dirtyHtml !== 'string') return '';

  if (typeof DOMParser === 'undefined') {
    // SSR / Node fallback: escape tags safely
    return escapeHtml(dirtyHtml);
  }

  try {
    const parser = new DOMParser();
    const parsed = parser.parseFromString(`<div>${dirtyHtml}</div>`, 'text/html');
    const sourceRoot = parsed.body.firstElementChild;
    if (!sourceRoot) return '';

    const cleanContainer = parsed.createElement('div');
    for (const child of Array.from(sourceRoot.childNodes)) {
      const cleanChild = sanitizeNode(child, parsed);
      if (cleanChild) cleanContainer.appendChild(cleanChild);
    }
    return cleanContainer.innerHTML;
  } catch {
    return escapeHtml(dirtyHtml);
  }
}

export function htmlToPlainText(html: string): string {
  if (!html) return '';
  if (typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const parsed = parser.parseFromString(sanitizeRichHtml(html), 'text/html');
      return (parsed.body.textContent || '').replace(/\s+/g, ' ').trim();
    } catch {
      // fall through
    }
  }
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Converts pasted plain text into safe HTML, auto-linking valid http(s) URLs.
 */
export function plainTextToSafeHtml(text: string): string {
  if (!text) return '';
  const urlRegex = /(https?:\/\/[^\s<>"'`]+)/gi;
  const lines = text.split(/\r?\n/);
  return lines
    .map((line) => {
      if (!line.trim()) return '<p><br></p>';
      let result = '';
      let lastIndex = 0;
      for (const match of line.matchAll(urlRegex)) {
        const idx = match.index ?? 0;
        const rawUrl = match[0];
        result += escapeHtml(line.slice(lastIndex, idx));
        const safeUrl = sanitizeWebUrl(rawUrl);
        if (safeUrl) {
          result += `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(rawUrl)}</a>`;
        } else {
          result += escapeHtml(rawUrl);
        }
        lastIndex = idx + rawUrl.length;
      }
      result += escapeHtml(line.slice(lastIndex));
      return `<p>${result}</p>`;
    })
    .join('');
}
