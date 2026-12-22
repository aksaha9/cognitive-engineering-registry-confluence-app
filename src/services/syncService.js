import {
  buildCategorySummary,
  classifyItem,
  clusterSubTopics,
  detectOverlaps,
  extractTopTokens,
} from './classifier.js';
import { crawlConfluencePages, crawlJiraIssues, deriveJiraBrowseUrl, extractSiteOrigin } from './crawler.js';
import { MAX_OVERLAPS, MAX_TOKENS } from './defaults.js';
import { getConfig, getIndex, saveIndex } from './storage.js';

const DAILY_INTERVAL_MS = 23 * 60 * 60 * 1000;

/**
 * Determines whether the hourly `scheduledTrigger` should run a sync based on
 * the admin's configured `crawlFrequency` (`hourly` | `daily` | `manual`).
 */
export function shouldRunScheduledSync(config, index, now = new Date()) {
  const frequency = config?.crawlFrequency || 'hourly';

  if (frequency === 'manual') {
    return {
      shouldRun: false,
      reason: 'Scheduled sync skipped: crawlFrequency is set to manual.',
    };
  }

  if (frequency === 'daily') {
    const lastSyncedAt = index?.lastSyncedAt ? Date.parse(index.lastSyncedAt) : NaN;
    if (Number.isFinite(lastSyncedAt)) {
      const elapsedMs = now.getTime() - lastSyncedAt;
      if (elapsedMs < DAILY_INTERVAL_MS) {
        return {
          shouldRun: false,
          reason: 'Scheduled sync skipped: daily crawl already completed within the last 23 hours.',
        };
      }
    }
    return {
      shouldRun: true,
      reason: 'Daily scheduled sync is due.',
    };
  }

  return {
    shouldRun: true,
    reason: 'Hourly scheduled sync is due.',
  };
}

/**
 * Classifies, tokenizes, clusters sub-topics, summarizes categories, and detects
 * overlapping pairs from raw crawled or previously stored items.
 *
 * Strips transient `fullText` fields so the persisted KVS index stays compact.
 */
export function buildIndexFromItems(rawItems, config, warnings = []) {
  const categories = config?.categories || [];

  const classified = rawItems.map((raw) => {
    const { category } = classifyItem(raw, categories);
    const combinedText = `${raw.title || ''} ${(raw.labels || []).join(' ')} ${raw.fullText || raw.excerpt || ''}`;
    const existingTokens = Array.isArray(raw.tokens) && raw.tokens.length > 0 ? raw.tokens : null;
    const tokens = raw.fullText
      ? extractTopTokens(combinedText, MAX_TOKENS)
      : existingTokens || extractTopTokens(combinedText, MAX_TOKENS);

    return {
      id: raw.id,
      sourceId: raw.sourceId,
      type: raw.type,
      title: raw.title,
      url: raw.url,
      spaceOrProject: raw.spaceOrProject,
      excerpt: raw.excerpt,
      labels: raw.labels || [],
      category,
      subTopic: 'General',
      tokens,
      updatedAt: raw.updatedAt || null,
    };
  });

  const clustered = clusterSubTopics(classified);
  const categorySummary = buildCategorySummary(clustered, categories);
  const overlaps = detectOverlaps(clustered, { threshold: 35, maxPairs: MAX_OVERLAPS });
  const indexedPages = clustered.filter((item) => item.type === 'confluence').length;
  const indexedIssues = clustered.filter((item) => item.type === 'jira').length;
  const configuredCategoriesCount =
    categories.length > 0
      ? categories.length
      : categorySummary.filter((entry) => entry.name !== 'Uncategorized').length;

  return {
    version: 2,
    lastSyncedAt: new Date().toISOString(),
    items: clustered,
    totals: {
      totalItems: clustered.length,
      indexedPages,
      indexedIssues,
      categories: configuredCategoriesCount,
      duplicateAlerts: overlaps.length,
    },
    categorySummary,
    overlaps,
    warnings: Array.isArray(warnings) ? [...warnings] : [],
  };
}

/**
 * Re-classifies an already-stored index against updated category rules without
 * making product REST calls (used by `saveConfig` for instant feedback).
 */
export async function reclassifyStoredIndex(config) {
  const existing = await getIndex();
  const categories = config?.categories || [];

  if (!existing.lastSyncedAt && existing.items.length === 0) {
    return {
      ...existing,
      categorySummary: buildCategorySummary([], categories),
      totals: {
        ...existing.totals,
        categories: categories.length,
      },
    };
  }

  const rebuilt = buildIndexFromItems(existing.items, config, existing.warnings);
  // Preserve the previous crawl timestamp since no fresh crawl occurred.
  rebuilt.lastSyncedAt = existing.lastSyncedAt;
  return saveIndex(rebuilt);
}

/**
 * Executes a full cross-product crawl (Confluence + gracefully degraded Jira),
 * classifies and clusters results, detects overlaps, and persists `cer:index`.
 */
export async function runRegistrySync({ reason = 'manual', siteUrl = '' } = {}) {
  console.log('CER sync started', { reason });
  const config = await getConfig();
  const fallbackOrigin = extractSiteOrigin(siteUrl);

  // Run Confluence and Jira crawls concurrently to stay well under Forge timeouts.
  const [confluenceResult, jiraResult] = await Promise.all([
    crawlConfluencePages(config, { siteUrl }),
    crawlJiraIssues(config, { siteOrigin: fallbackOrigin }),
  ]);

  // Always prefer the real tenant origin reported by Confluence's `_links.base`
  // (with `context.siteUrl` fallback) so Jira links never use `api.atlassian.com`.
  const resolvedSiteOrigin = confluenceResult.siteOrigin || fallbackOrigin;
  const jiraItems = resolvedSiteOrigin
    ? jiraResult.items.map((item) => ({
        ...item,
        url: deriveJiraBrowseUrl({ key: item.sourceId }, resolvedSiteOrigin),
      }))
    : jiraResult.items;

  const rawItems = [...confluenceResult.items, ...jiraItems];
  const warnings = [...confluenceResult.warnings, ...jiraResult.warnings];
  const builtIndex = buildIndexFromItems(rawItems, config, warnings);
  const savedIndex = await saveIndex(builtIndex);

  console.log('CER sync finished', {
    reason,
    totals: savedIndex.totals,
    warningCount: savedIndex.warnings.length,
  });

  return { config, index: savedIndex };
}

/**
 * Ensures the KVS index has been populated at least once before serving search
 * or Rovo agent queries, so evaluators never encounter an empty initial state.
 */
export async function ensureIndexPopulated({ reason = 'auto', siteUrl = '' } = {}) {
  const [config, index] = await Promise.all([getConfig(), getIndex()]);
  if (!index.lastSyncedAt || index.items.length === 0) {
    return runRegistrySync({ reason, siteUrl });
  }
  return { config, index };
}
