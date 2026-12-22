/**
 * Pure HTML/ADF text-extraction and URL/cursor helpers for Cognitive Engineering Registry.
 *
 * This module intentionally has ZERO `@forge/*` imports so `node --test` and
 * pure Node.js modules can import and test it directly without mocking Forge.
 */

const NAMED_HTML_ENTITIES = {
  rsquo: "'",
  lsquo: "'",
  sbquo: "'",
  apos: "'",
  ldquo: '"',
  rdquo: '"',
  bdquo: '"',
  quot: '"',
  mdash: ' ',
  hellip: ' ',
  bull: ' ',
  middot: ' ',
  nbsp: ' ',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  copy: ' ',
  reg: ' ',
  trade: ' ',
  times: ' ',
  rarr: ' ',
  larr: ' ',
  ndash: '-',
  amp: '&',
  lt: '<',
  gt: '>',
};

const NUMERIC_ENTITY_OVERRIDES = {
  0x2018: "'",
  0x2019: "'",
  0x201c: '"',
  0x201d: '"',
  0x00a0: ' ',
  0x2014: ' ',
  0x2026: ' ',
  0x2013: '-',
};

/**
 * Maps a parsed Unicode code point to a clean ASCII-friendly character,
 * falling back to `' '` for invalid code points.
 */
function decodeCodePoint(codePoint) {
  if (!Number.isInteger(codePoint) || codePoint <= 0 || codePoint > 0x10ffff) {
    return ' ';
  }

  if (NUMERIC_ENTITY_OVERRIDES[codePoint]) {
    return NUMERIC_ENTITY_OVERRIDES[codePoint];
  }

  try {
    return String.fromCodePoint(codePoint);
  } catch {
    return ' ';
  }
}

/**
 * Performs a single pass decoding known named HTML entities and numeric
 * decimal/hex entities. Unrecognized named entities are left intact so a
 * subsequent pass (for double-encoded `&amp;rsquo;`) can resolve them first.
 */
function decodeEntitiesSinglePass(text) {
  return text
    .replace(/&([a-zA-Z]+);/g, (match, name) => {
      const mapped = NAMED_HTML_ENTITIES[name.toLowerCase()];
      return mapped !== undefined ? mapped : match;
    })
    .replace(/&#(\d+);/g, (_, decimal) => decodeCodePoint(Number.parseInt(decimal, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => decodeCodePoint(Number.parseInt(hex, 16)));
}

/**
 * Decodes HTML entities (including smart quotes, typography punctuation, numeric
 * decimal/hex entities, and double-encoded entities) and normalizes literal
 * Unicode curly quotes and non-breaking spaces.
 *
 * @param {string} text
 * @returns {string}
 */
export function decodeHtmlEntities(text) {
  if (typeof text !== 'string' || !text) {
    return '';
  }

  // Run up to 2 passes so double-encoded entities like `&amp;rsquo;` resolve cleanly.
  let decoded = decodeEntitiesSinglePass(text);
  decoded = decodeEntitiesSinglePass(decoded);

  return decoded
    .replace(/&[a-zA-Z]{2,12};/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u00a0/g, ' ');
}

/**
 * Strips Confluence storage format HTML/XML (including `<ac:*>` macros and
 * `<script>`/`<style>` blocks) cleanly down to readable plain text.
 *
 * @param {string} html
 * @returns {string}
 */
export function stripConfluenceHtml(html) {
  if (typeof html !== 'string' || !html) {
    return '';
  }

  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<ac:parameter[^>]*>[\s\S]*?<\/ac:parameter>/gi, ' ');

  // Replace tags with a space so adjacent block elements don't glue words together.
  const withoutTags = withoutScripts.replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(withoutTags).replace(/\s+/g, ' ').trim();
}

/**
 * Safely flattens a Jira Atlassian Document Format (ADF) JSON tree into plain text.
 * Handles plain strings, null/undefined, nested content arrays, hard breaks, and mentions.
 */
export function extractAdfText(doc) {
  if (!doc) {
    return '';
  }

  if (typeof doc === 'string') {
    return doc.replace(/\s+/g, ' ').trim();
  }

  const parts = [];

  function walk(node) {
    if (!node || typeof node !== 'object') {
      return;
    }

    if (typeof node.text === 'string') {
      parts.push(node.text);
    }

    if (node.type === 'hardBreak') {
      parts.push(' ');
    }

    if (node.type === 'mention' && typeof node.attrs?.text === 'string') {
      parts.push(node.attrs.text);
    }

    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        walk(child);
      }
      // Add subtle boundary spacing after block-level nodes.
      if (
        node.type === 'paragraph' ||
        node.type === 'heading' ||
        node.type === 'listItem' ||
        node.type === 'codeBlock' ||
        node.type === 'blockquote'
      ) {
        parts.push(' ');
      }
    }
  }

  walk(doc);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Extracts the opaque `cursor` query parameter from a Confluence v2 `_links.next`
 * relative URL so we never interpolate raw path strings into Forge's `route` tag.
 */
export function extractCursorFromNextLink(nextLink) {
  if (typeof nextLink !== 'string' || !nextLink) {
    return null;
  }

  try {
    const parsed = new URL(nextLink, 'https://placeholder.invalid');
    return parsed.searchParams.get('cursor') || null;
  } catch {
    return null;
  }
}

/**
 * Normalizes a Confluence `_links.base` URL or Forge `context.siteUrl` into a
 * bare tenant site origin (for example `https://one-atlas-waqb.atlassian.net`).
 *
 * Strips trailing `/wiki` paths and explicitly rejects `api.atlassian.com` so
 * user-facing links never point at the Forge API proxy host.
 *
 * @param {string} urlOrBase
 * @returns {string}
 */
export function extractSiteOrigin(urlOrBase) {
  if (typeof urlOrBase !== 'string') {
    return '';
  }

  const trimmed = urlOrBase.trim().replace(/\/wiki\/?$/i, '').replace(/\/+$/, '');
  if (!trimmed) {
    return '';
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    if (parsed.hostname.toLowerCase() === 'api.atlassian.com') {
      return '';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

/**
 * Derives the user-clickable Jira issue browse URL using the real site origin
 * (never `issue.self`, whose host inside Forge is `api.atlassian.com`).
 *
 * @param {object} issue
 * @param {string} [siteOrigin='']
 * @returns {string}
 */
export function deriveJiraBrowseUrl(issue, siteOrigin = '') {
  const key = issue?.key || '';
  if (!key) {
    return '';
  }

  const origin = extractSiteOrigin(siteOrigin);
  return origin ? `${origin}/browse/${key}` : `/browse/${key}`;
}
