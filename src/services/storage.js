import { kvs } from '@forge/kvs';
import {
  CONFIG_KEY,
  CRAWL_FREQUENCIES,
  INDEX_KEY,
  MAX_EXCERPT_LENGTH,
  MAX_KVS_BYTES,
  MAX_LABELS,
  MAX_OVERLAPS,
  MAX_TITLE_LENGTH,
  MAX_TOKENS,
  createDefaultConfig,
  createEmptyIndex,
} from './defaults.js';

/**
 * Normalizes a string list by trimming entries, discarding blanks, and
 * removing case-insensitive duplicates while preserving readable casing.
 */
function normalizeStringList(values, { uppercase = false, lowercase = false, maxItems = 50 } = {}) {
  if (!Array.isArray(values)) {
    return [];
  }

  const seen = new Set();
  const result = [];

  for (const raw of values) {
    if (typeof raw !== 'string') {
      continue;
    }

    let cleaned = raw.trim();
    if (!cleaned) {
      continue;
    }

    if (uppercase) {
      cleaned = cleaned.toUpperCase();
    } else if (lowercase) {
      cleaned = cleaned.toLowerCase();
    }

    const dedupeKey = cleaned.toLowerCase();
    if (seen.has(dedupeKey)) {
      continue;
    }

    seen.add(dedupeKey);
    result.push(cleaned);

    if (result.length >= maxItems) {
      break;
    }
  }

  return result;
}

/**
 * Generates a URL-safe slug ID for custom categories created by admins.
 */
function slugifyCategoryId(name) {
  return String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'custom-category';
}

/**
 * Normalizes and validates an incoming `Config` object so partial updates
 * or older stored shapes always conform to the Phase 2 contract.
 */
export function normalizeConfig(input) {
  const defaults = createDefaultConfig();
  const source = input && typeof input === 'object' ? input : {};

  // Validate categories list; fall back to defaults if empty or invalid.
  let categories = defaults.categories;
  if (Array.isArray(source.categories) && source.categories.length > 0) {
    const seenIds = new Set();
    const cleanedCategories = [];

    for (const rawCategory of source.categories) {
      const name = typeof rawCategory?.name === 'string' ? rawCategory.name.trim() : '';
      if (!name) {
        continue;
      }

      const baseId =
        typeof rawCategory?.id === 'string' && rawCategory.id.trim()
          ? slugifyCategoryId(rawCategory.id)
          : slugifyCategoryId(name);

      let uniqueId = baseId;
      let suffix = 2;
      while (seenIds.has(uniqueId)) {
        uniqueId = `${baseId}-${suffix}`;
        suffix += 1;
      }
      seenIds.add(uniqueId);

      const keywords = normalizeStringList(rawCategory?.keywords, {
        lowercase: true,
        maxItems: 40,
      });

      cleanedCategories.push({
        id: uniqueId,
        name: name.slice(0, 60),
        keywords,
      });
    }

    if (cleanedCategories.length > 0) {
      categories = cleanedCategories;
    }
  }

  // Validate crawl frequency against the supported allowlist.
  const crawlFrequency = CRAWL_FREQUENCIES.includes(source.crawlFrequency)
    ? source.crawlFrequency
    : defaults.crawlFrequency;

  return {
    categories,
    confluenceSpaces: normalizeStringList(source.confluenceSpaces, {
      uppercase: true,
      maxItems: 100,
    }),
    jiraProjects: normalizeStringList(source.jiraProjects, {
      uppercase: true,
      maxItems: 100,
    }),
    crawlFrequency,
    updatedAt: typeof source.updatedAt === 'string' ? source.updatedAt : null,
  };
}

/**
 * Truncates text safely to a maximum length without leaving broken whitespace.
 */
function truncateText(text, maxLength) {
  if (typeof text !== 'string') {
    return '';
  }

  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= maxLength) {
    return collapsed;
  }

  return `${collapsed.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`;
}

/**
 * Compacts an individual `IndexedItem` so stored KVS values remain small
 * and predictable.
 */
function compactItem(item, { maxExcerpt = MAX_EXCERPT_LENGTH, maxTokens = MAX_TOKENS } = {}) {
  return {
    id: String(item.id || ''),
    sourceId: String(item.sourceId || ''),
    type: item.type === 'jira' ? 'jira' : 'confluence',
    title: truncateText(String(item.title || 'Untitled'), MAX_TITLE_LENGTH),
    url: typeof item.url === 'string' ? item.url : '',
    spaceOrProject: String(item.spaceOrProject || '').slice(0, 32),
    excerpt: truncateText(String(item.excerpt || ''), maxExcerpt),
    labels: Array.isArray(item.labels)
      ? item.labels
          .filter((label) => typeof label === 'string' && label.trim().length > 0)
          .slice(0, MAX_LABELS)
          .map((label) => label.trim().slice(0, 40))
      : [],
    category: typeof item.category === 'string' && item.category ? item.category : 'Uncategorized',
    subTopic: typeof item.subTopic === 'string' && item.subTopic ? item.subTopic : 'General',
    tokens: Array.isArray(item.tokens)
      ? item.tokens
          .filter((token) => typeof token === 'string' && token.length > 0)
          .slice(0, maxTokens)
          .map((token) => token.slice(0, 32))
      : [],
    updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : null,
  };
}

/**
 * Calculates UTF-8 byte length of a JSON-serializable object.
 * Forge KVS enforces a 240 KB per-value size limit in bytes (not characters).
 */
function getJsonByteLength(value) {
  return Buffer.byteLength(JSON.stringify(value), 'utf8');
}

/**
 * Reads the persisted registry configuration from Forge KVS (`cer:config`).
 * Returns defaults merged safely when no config has been saved yet.
 */
export async function getConfig() {
  const stored = await kvs.get(CONFIG_KEY);
  return normalizeConfig(stored);
}

/**
 * Validates, timestamps, and persists the registry configuration in Forge KVS.
 */
export async function saveConfig(input) {
  const normalized = normalizeConfig({
    ...input,
    updatedAt: new Date().toISOString(),
  });

  await kvs.set(CONFIG_KEY, normalized);
  return normalized;
}

/**
 * Reads the persisted `RegistryIndex` from Forge KVS (`cer:index`).
 * Returns an empty initialized index if no sync has run yet.
 */
export async function getIndex() {
  const stored = await kvs.get(INDEX_KEY);
  if (!stored || typeof stored !== 'object') {
    return createEmptyIndex();
  }

  return {
    ...createEmptyIndex(),
    ...stored,
    items: Array.isArray(stored.items) ? stored.items : [],
    categorySummary: Array.isArray(stored.categorySummary) ? stored.categorySummary : [],
    overlaps: Array.isArray(stored.overlaps) ? stored.overlaps : [],
    warnings: Array.isArray(stored.warnings) ? stored.warnings : [],
  };
}

/**
 * Persists `RegistryIndex` to Forge KVS (`cer:index`) while guaranteeing the
 * serialized value stays safely below the 240 KB KVS limit (`MAX_KVS_BYTES`).
 */
export async function saveIndex(index) {
  const warnings = Array.isArray(index?.warnings) ? [...index.warnings] : [];
  const rawItems = Array.isArray(index?.items) ? index.items : [];
  const overlaps = Array.isArray(index?.overlaps) ? index.overlaps.slice(0, MAX_OVERLAPS) : [];
  const categorySummary = Array.isArray(index?.categorySummary) ? index.categorySummary : [];

  const buildPayload = (items, extraWarning = null) => {
    const nextWarnings = extraWarning ? [...warnings, extraWarning] : [...warnings];
    const indexedPages = items.filter((item) => item.type === 'confluence').length;
    const indexedIssues = items.filter((item) => item.type === 'jira').length;
    const categoriesCount =
      Number.isInteger(index?.totals?.categories) && index.totals.categories > 0
        ? index.totals.categories
        : categorySummary.filter((entry) => entry.name !== 'Uncategorized').length;

    return {
      version: 2,
      lastSyncedAt: index?.lastSyncedAt || new Date().toISOString(),
      items,
      totals: {
        totalItems: items.length,
        indexedPages,
        indexedIssues,
        categories: categoriesCount,
        duplicateAlerts: overlaps.length,
      },
      categorySummary,
      overlaps,
      warnings: nextWarnings,
    };
  };

  // Pass 1: Standard compact representation.
  let payload = buildPayload(rawItems.map((item) => compactItem(item)));

  // Pass 2: Trim tokens and excerpts if payload exceeds our safe byte threshold.
  if (getJsonByteLength(payload) > MAX_KVS_BYTES) {
    payload = buildPayload(
      rawItems.map((item) => compactItem(item, { maxExcerpt: 140, maxTokens: 12 })),
      'Index metadata was compacted (shorter excerpts/tokens) to stay within the Forge KVS 240 KB limit.'
    );
  }

  // Pass 3: As a last resort, retain the most recently updated items until it fits.
  if (getJsonByteLength(payload) > MAX_KVS_BYTES) {
    const sorted = [...payload.items].sort((a, b) =>
      String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
    );

    const kept = [];
    for (const item of sorted) {
      kept.push(item);
      const candidate = buildPayload(
        kept,
        `Index was capped at ${kept.length} items to stay within the Forge KVS 240 KB value limit.`
      );
      if (getJsonByteLength(candidate) > MAX_KVS_BYTES) {
        kept.pop();
        break;
      }
    }

    payload = buildPayload(
      kept,
      `Index was capped at ${kept.length} of ${rawItems.length} items to stay within the Forge KVS 240 KB value limit.`
    );
  }

  await kvs.set(INDEX_KEY, payload);
  return payload;
}
