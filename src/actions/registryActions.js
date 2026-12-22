import {
  buildCategorySummary,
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

function formatSearchResultItem(item) {
  const score = Number.isFinite(item?.matchScore) ? item.matchScore : 0;
  return {
    id: item.id,
    sourceId: item.sourceId,
    type: item.type,
    title: item.title,
    url: item.url || '',
    spaceOrProject: item.spaceOrProject || '',
    category: item.category || 'Uncategorized',
    subTopic: item.subTopic || 'General',
    excerpt: item.excerpt || '',
    matchScore: score,
    riskLevel: score >= 60 ? 'High' : score >= 30 ? 'Medium' : 'Low',
    recommendation:
      score >= 60
        ? 'Edit Existing'
        : score >= 30
          ? 'Create Complementary'
          : 'Safe to Create',
    updatedAt: item.updatedAt || null,
  };
}

/**
 * Handles the `search-registry` Rovo action.
 *
 * @param {object} payload - `{ query: string, category?: string }`
 * @returns {Promise<object>} Ranked matching Confluence pages and Jira issues.
 */
export async function searchRegistry(payload, context) {
  try {
    const query = typeof payload?.query === 'string' ? payload.query.trim() : '';
    const category =
      typeof payload?.category === 'string' && payload.category.trim().length > 0
        ? payload.category.trim()
        : null;

    const { index } = await ensureIndexPopulated({
      reason: 'rovo-search-registry',
      siteUrl: context?.siteUrl || '',
    });
    const rawResults = searchIndexItems(query, index, { category, limit: 10 });
    const results = rawResults.map(formatSearchResultItem);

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
export async function checkDuplicates(payload, context) {
  try {
    const topic = typeof payload?.topic === 'string' ? payload.topic.trim() : '';
    const spaceKey =
      typeof payload?.spaceKey === 'string' && payload.spaceKey.trim().length > 0
        ? payload.spaceKey.trim().toUpperCase()
        : null;

    const { index } = await ensureIndexPopulated({
      reason: 'rovo-check-duplicates',
      siteUrl: context?.siteUrl || '',
    });
    const matches = topic
      ? findRelatedItems(topic, index, { limit: 8, minScore: 15 })
      : [];
    const risk = summarizeDuplicateRisk(matches);

    const potentialDuplicates = matches.map((match) => ({
      id: match.id,
      sourceId: match.sourceId,
      type: match.type,
      title: match.title,
      url: match.url || '',
      spaceOrProject: match.spaceOrProject || '',
      category: match.category || 'Uncategorized',
      subTopic: match.subTopic || 'General',
      excerpt: match.excerpt || '',
      score: match.score,
      riskLevel: match.riskLevel,
      recommendation: match.recommendation,
      matchedTerms: Array.isArray(match.matchedTerms) ? match.matchedTerms : [],
    }));

    return {
      action: 'check-duplicates',
      topic,
      spaceKey,
      riskLevel: risk.riskLevel,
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
      riskLevel: 'Low',
      duplicateRisk: 'Low',
      recommendation: 'Safe to Create',
      potentialDuplicates: [],
    };
  }
}

/**
 * Handles the `get-category-overview` Rovo action.
 *
 * Always computes summaries against `config.categories` so 0-match configured
 * categories (knowledge gaps such as `DevSecOps` or `AI Security`) are
 * included even if the stored snapshot predates a category rule update.
 *
 * @param {object} payload - `{ category?: string }`
 * @returns {Promise<object>} Category counts, sub-topics, knowledge gaps, and top overlaps.
 */
export async function getCategoryOverview(payload, context) {
  try {
    const requestedCategory =
      typeof payload?.category === 'string' && payload.category.trim().length > 0
        ? payload.category.trim()
        : null;

    const { config, index } = await ensureIndexPopulated({
      reason: 'rovo-category-overview',
      siteUrl: context?.siteUrl || '',
    });
    const configuredCategories = Array.isArray(config?.categories) ? config.categories : [];
    const summary = buildCategorySummary(index.items || [], configuredCategories);

    const normalizedSummary = summary.map((entry) => ({
      name: entry.name,
      category: entry.name,
      count: entry.count,
      total: entry.count,
      confluenceCount: entry.confluenceCount,
      jiraCount: entry.jiraCount,
      subTopics: entry.subTopics || [],
    }));

    const categories = requestedCategory
      ? normalizedSummary.filter((entry) =>
          entry.name.toLowerCase().includes(requestedCategory.toLowerCase())
        )
      : normalizedSummary;

    const emptyCategories = normalizedSummary
      .filter((entry) => entry.name !== 'Uncategorized' && entry.count === 0)
      .map((entry) => entry.name);

    return {
      action: 'get-category-overview',
      requestedCategory,
      lastSyncedAt: index.lastSyncedAt,
      configuredCategoriesCount: configuredCategories.length,
      totals: {
        ...(index.totals || {}),
        categories: configuredCategories.length,
      },
      categories,
      emptyCategories,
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
      emptyCategories: [],
    };
  }
}
