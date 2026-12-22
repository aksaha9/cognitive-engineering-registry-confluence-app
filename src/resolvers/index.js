import Resolver from '@forge/resolver';
import {
  buildCategorySummary,
  classifyItem,
  findRelatedItems,
  searchIndexItems,
  summarizeDuplicateRisk,
} from '../services/classifier.js';
import { fetchSingleConfluencePage } from '../services/crawler.js';
import { getConfig, getIndex, saveConfig } from '../services/storage.js';
import {
  ensureIndexPopulated,
  reclassifyStoredIndex,
  runRegistrySync,
} from '../services/syncService.js';

const resolver = new Resolver();

/**
 * Formats a safe error message for returning as data from a Forge resolver.
 * Per Forge best practices, resolvers must NEVER throw unhandled errors because
 * the UI would stay stuck in a loading state with no visible feedback.
 */
function toErrorMessage(error, fallback) {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

/**
 * Builds a compact summary of the index payload suitable for the Global Page
 * state without sending large unnecessary fields back over the bridge.
 */
function formatStateResponse(config, index) {
  const configuredCategories = Array.isArray(config?.categories) ? config.categories : [];
  const items = Array.isArray(index?.items) ? index.items : [];
  const categorySummary = buildCategorySummary(items, configuredCategories);

  return {
    config,
    index: {
      version: index.version || 2,
      lastSyncedAt: index.lastSyncedAt || null,
      totals: {
        ...(index.totals || {}),
        totalItems: items.length,
        categories: configuredCategories.length,
      },
      categorySummary,
      overlaps: index.overlaps || [],
      warnings: index.warnings || [],
      // Keep items available for UI filtering while staying well under the 5 MB bridge limit.
      items,
    },
  };
}

/**
 * `getRegistryState` — Loads current persisted `cer:config` and `cer:index`.
 */
resolver.define('getRegistryState', async () => {
  try {
    const [config, index] = await Promise.all([getConfig(), getIndex()]);
    return formatStateResponse(config, index);
  } catch (error) {
    const message = toErrorMessage(error, 'Failed to load registry state.');
    console.error('getRegistryState failed:', message);
    return { error: message };
  }
});

/**
 * `syncNow` — Triggers an immediate cross-product crawl and updates KVS.
 */
resolver.define('syncNow', async ({ context }) => {
  try {
    if (!context?.accountId) {
      return { error: 'User context is required to trigger a manual sync.' };
    }

    const { config, index } = await runRegistrySync({
      reason: 'manual-ui',
      siteUrl: context?.siteUrl || '',
    });
    return {
      synced: true,
      ...formatStateResponse(config, index),
    };
  } catch (error) {
    const message = toErrorMessage(error, 'Failed to synchronize registry.');
    console.error('syncNow failed:', message);
    return { error: message };
  }
});

/**
 * `saveConfig` — Saves updated category rules, space/project filters, and
 * crawl frequency, then re-classifies any existing indexed items in place.
 */
resolver.define('saveConfig', async ({ payload, context }) => {
  try {
    if (!context?.accountId) {
      return { error: 'User context is required to update registry configuration.' };
    }

    const config = await saveConfig(payload);
    const index = await reclassifyStoredIndex(config);
    return {
      saved: true,
      ...formatStateResponse(config, index),
    };
  } catch (error) {
    const message = toErrorMessage(error, 'Failed to save registry configuration.');
    console.error('saveConfig failed:', message);
    return { error: message };
  }
});

/**
 * `searchRegistry` — Searches indexed Confluence pages and Jira issues.
 * Auto-populates the index if no sync has occurred yet.
 */
resolver.define('searchRegistry', async ({ payload, context }) => {
  try {
    const query = typeof payload?.query === 'string' ? payload.query.trim() : '';
    const category = typeof payload?.category === 'string' ? payload.category.trim() : null;
    const type = typeof payload?.type === 'string' ? payload.type.trim() : null;
    const limit = Number.isInteger(payload?.limit) ? payload.limit : 20;

    const { index } = await ensureIndexPopulated({
      reason: 'ui-search',
      siteUrl: context?.siteUrl || '',
    });
    const results = searchIndexItems(query, index, { category, type, limit });

    return {
      query,
      category: category || null,
      type: type || null,
      totalMatches: results.length,
      results,
      lastSyncedAt: index.lastSyncedAt,
      warnings: index.warnings || [],
    };
  } catch (error) {
    const message = toErrorMessage(error, 'Failed to search the registry.');
    console.error('searchRegistry failed:', message);
    return { error: message };
  }
});

/**
 * `getPageAnalysis` — Inspects the active Confluence page (via live `.asUser()`
 * fetch with fallback to the stored index) and returns its broad category,
 * sub-topic, duplicate risk assessment, and ranked related pages/tickets.
 */
resolver.define('getPageAnalysis', async ({ payload, context }) => {
  try {
    const contentId =
      (payload?.contentId && String(payload.contentId)) ||
      (context?.extension?.content?.id && String(context.extension.content.id)) ||
      null;
    const spaceKey =
      (context?.extension?.space?.key && String(context.extension.space.key)) || null;

    const { config, index } = await ensureIndexPopulated({
      reason: 'byline-analysis',
      siteUrl: context?.siteUrl || '',
    });
    const warnings = [...(index.warnings || [])];
    const pageIndexId = contentId ? `confluence:${contentId}` : null;
    const indexedItem = pageIndexId
      ? index.items.find((item) => item.id === pageIndexId) || null
      : null;

    let livePage = null;
    if (contentId) {
      const fetchResult = await fetchSingleConfluencePage(contentId);
      livePage = fetchResult.page;
      if (fetchResult.warning) {
        warnings.push(fetchResult.warning);
      }
    }

    const analysisTarget = livePage || indexedItem;
    if (!analysisTarget) {
      return {
        contentId,
        spaceKey,
        title: null,
        indexed: false,
        category: 'Uncategorized',
        subTopic: 'General',
        riskLevel: 'Low',
        recommendation: 'Safe to Create',
        topScore: 0,
        relatedItems: [],
        lastSyncedAt: index.lastSyncedAt,
        warnings,
      };
    }

    const classification = classifyItem(
      {
        title: analysisTarget.title || '',
        labels: analysisTarget.labels || [],
        spaceOrProject: spaceKey || indexedItem?.spaceOrProject || '',
        excerpt: analysisTarget.excerpt || '',
        fullText: analysisTarget.fullText || analysisTarget.excerpt || '',
      },
      config.categories
    );

    const relatedItems = findRelatedItems(
      {
        title: analysisTarget.title || '',
        text: analysisTarget.fullText || analysisTarget.excerpt || '',
        labels: analysisTarget.labels || [],
      },
      index,
      {
        excludeId: pageIndexId,
        limit: 5,
        minScore: 15,
      }
    );

    const risk = summarizeDuplicateRisk(relatedItems);

    return {
      contentId,
      spaceKey: spaceKey || indexedItem?.spaceOrProject || null,
      title: analysisTarget.title || null,
      indexed: Boolean(indexedItem),
      category: classification.category,
      subTopic: indexedItem?.subTopic || 'General',
      riskLevel: risk.riskLevel,
      recommendation: risk.recommendation,
      topScore: risk.topScore,
      relatedItems,
      lastSyncedAt: index.lastSyncedAt,
      warnings,
    };
  } catch (error) {
    const message = toErrorMessage(error, 'Failed to analyze this Confluence page.');
    console.error('getPageAnalysis failed:', message);
    return { error: message };
  }
});

// Export the compiled definitions map referenced by `index.handler` in manifest.yml.
export const handler = resolver.getDefinitions();
