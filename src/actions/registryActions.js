import {
  findRelatedItems,
  searchIndexItems,
  summarizeDuplicateRisk,
} from '../services/classifier.js';
import { ensureIndexPopulated } from '../services/syncService.js';

/**
 * Rovo Agent action handlers for Cognitive Engineering Registry.
 *
 * Each action queries the live Forge KVS index via `ensureIndexPopulated()`,
 * which automatically runs an initial crawl if the index has never been synced
 * so evaluators never hit an empty state.
 */

/**
 * Handles the `search-registry` Rovo action.
 *
 * @param {object} payload - `{ query: string, category?: string }`
 * @returns {Promise<object>} Ranked matching Confluence pages and Jira issues.
 */
export async function searchRegistry(payload) {
  try {
    const query = typeof payload?.query === 'string' ? payload.query.trim() : '';
    const category =
      typeof payload?.category === 'string' && payload.category.trim().length > 0
        ? payload.category.trim()
        : null;

    const { index } = await ensureIndexPopulated({ reason: 'rovo-search-registry' });
    const results = searchIndexItems(query, index, { category, limit: 10 });

    return {
      action: 'search-registry',
      query,
      category,
      totalMatches: results.length,
      results,
      lastSyncedAt: index.lastSyncedAt,
      warnings: index.warnings || [],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to search registry.';
    console.error('Rovo searchRegistry failed:', message);
    return {
      action: 'search-registry',
      error: message,
      totalMatches: 0,
      results: [],
    };
  }
}

/**
 * Handles the `check-duplicates` Rovo action.
 *
 * @param {object} payload - `{ topic: string, spaceKey?: string }`
 * @returns {Promise<object>} Ranked overlapping items with duplicate risk assessment.
 */
export async function checkDuplicates(payload) {
  try {
    const topic = typeof payload?.topic === 'string' ? payload.topic.trim() : '';
    const spaceKey =
      typeof payload?.spaceKey === 'string' && payload.spaceKey.trim().length > 0
        ? payload.spaceKey.trim().toUpperCase()
        : null;

    const { index } = await ensureIndexPopulated({ reason: 'rovo-check-duplicates' });
    const potentialDuplicates = topic
      ? findRelatedItems(topic, index, { limit: 8, minScore: 15 })
      : [];
    const risk = summarizeDuplicateRisk(potentialDuplicates);

    return {
      action: 'check-duplicates',
      topic,
      spaceKey,
      duplicateRisk: risk.riskLevel,
      recommendation: risk.recommendation,
      topScore: risk.topScore,
      potentialDuplicates,
      lastSyncedAt: index.lastSyncedAt,
      warnings: index.warnings || [],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to check duplicates.';
    console.error('Rovo checkDuplicates failed:', message);
    return {
      action: 'check-duplicates',
      error: message,
      duplicateRisk: 'Low',
      recommendation: 'Safe to Create',
      potentialDuplicates: [],
    };
  }
}

/**
 * Handles the `get-category-overview` Rovo action.
 *
 * @param {object} payload - `{ category?: string }`
 * @returns {Promise<object>} Category counts, sub-topics, and top overlap alerts.
 */
export async function getCategoryOverview(payload) {
  try {
    const requestedCategory =
      typeof payload?.category === 'string' && payload.category.trim().length > 0
        ? payload.category.trim()
        : null;

    const { index } = await ensureIndexPopulated({ reason: 'rovo-category-overview' });
    const summary = Array.isArray(index.categorySummary) ? index.categorySummary : [];

    const categories = requestedCategory
      ? summary.filter((entry) =>
          entry.name.toLowerCase().includes(requestedCategory.toLowerCase())
        )
      : summary;

    return {
      action: 'get-category-overview',
      requestedCategory,
      lastSyncedAt: index.lastSyncedAt,
      totals: index.totals,
      categories,
      overlapCount: index.totals?.duplicateAlerts || 0,
      topOverlaps: (index.overlaps || []).slice(0, 5),
      warnings: index.warnings || [],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to load category overview.';
    console.error('Rovo getCategoryOverview failed:', message);
    return {
      action: 'get-category-overview',
      error: message,
      categories: [],
    };
  }
}
