/**
 * Rovo Agent action handler stubs for Cognitive Engineering Registry.
 *
 * In Atlassian Forge, each `action` module in `manifest.yml` points to a
 * backend function handler. When Rovo invokes an action, Forge passes:
 *   - `payload`: an object containing the declared `inputs` from manifest.yml
 *   - `context`: runtime metadata (such as installContext / account context)
 *
 * The JSON object returned by each function is passed back to the Rovo Agent,
 * which uses it to compose its response to the user.
 */

const STUB_CATEGORIES = [
  { id: 'architecture', name: 'Architecture & RFCs', count: 0, status: 'Pending Sync' },
  { id: 'apis', name: 'APIs & Services', count: 0, status: 'Pending Sync' },
  { id: 'infrastructure', name: 'Infrastructure & DevOps', count: 0, status: 'Pending Sync' },
  { id: 'runbooks', name: 'Runbooks & Operations', count: 0, status: 'Pending Sync' },
];

/**
 * Handles the `search-registry` Rovo action.
 * Searches indexed Confluence pages and Jira issues (stubbed in Phase 1).
 *
 * @param {object} payload - Action input arguments (`query`, optional `category`).
 * @returns {Promise<object>} Placeholder JSON result for Rovo.
 */
export async function searchRegistry(payload) {
  const query = typeof payload?.query === 'string' ? payload.query.trim() : '';
  const category =
    typeof payload?.category === 'string' && payload.category.trim().length > 0
      ? payload.category.trim()
      : null;

  console.log('CER stub action invoked: search-registry', {
    hasQuery: query.length > 0,
    category,
  });

  return {
    status: 'stub',
    phase: 1,
    action: 'search-registry',
    query,
    category,
    totalMatches: 0,
    results: [],
    message:
      'Phase 1 shell active. Registry search indexing will be implemented in a subsequent phase.',
  };
}

/**
 * Handles the `check-duplicates` Rovo action.
 * Checks whether a proposed topic overlaps with existing work (stubbed in Phase 1).
 *
 * @param {object} payload - Action input arguments (`topic`, optional `spaceKey`).
 * @returns {Promise<object>} Placeholder JSON result for Rovo.
 */
export async function checkDuplicates(payload) {
  const topic = typeof payload?.topic === 'string' ? payload.topic.trim() : '';
  const spaceKey =
    typeof payload?.spaceKey === 'string' && payload.spaceKey.trim().length > 0
      ? payload.spaceKey.trim()
      : null;

  console.log('CER stub action invoked: check-duplicates', {
    hasTopic: topic.length > 0,
    spaceKey,
  });

  return {
    status: 'stub',
    phase: 1,
    action: 'check-duplicates',
    topic,
    spaceKey,
    duplicateRisk: 'unknown',
    potentialDuplicates: [],
    message:
      'Phase 1 shell active. Duplicate detection will be enabled once indexing is implemented.',
  };
}

/**
 * Handles the `get-category-overview` Rovo action.
 * Returns a high-level summary of registry categories (stubbed in Phase 1).
 *
 * @param {object} payload - Action input arguments (optional `category`).
 * @returns {Promise<object>} Placeholder JSON result for Rovo.
 */
export async function getCategoryOverview(payload) {
  const requestedCategory =
    typeof payload?.category === 'string' && payload.category.trim().length > 0
      ? payload.category.trim()
      : null;

  // If a specific category filter was passed, return matching stub rows case-insensitively.
  const categories = requestedCategory
    ? STUB_CATEGORIES.filter(
        (item) =>
          item.id.toLowerCase() === requestedCategory.toLowerCase() ||
          item.name.toLowerCase().includes(requestedCategory.toLowerCase())
      )
    : STUB_CATEGORIES;

  console.log('CER stub action invoked: get-category-overview', {
    requestedCategory,
  });

  return {
    status: 'stub',
    phase: 1,
    action: 'get-category-overview',
    requestedCategory,
    lastSyncedAt: null,
    categories,
    message:
      'Phase 1 shell active. Category counts will populate after the hourly sync crawler is implemented.',
  };
}
