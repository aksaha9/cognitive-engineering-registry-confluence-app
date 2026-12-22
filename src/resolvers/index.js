import Resolver from '@forge/resolver';

/**
 * Shared placeholder category list returned during Phase 1.
 * Once the background crawler and Forge Storage index are added in a later phase,
 * this data will be replaced by live aggregated counts from storage.
 */
const STUB_CATEGORIES = [
  { id: 'architecture', name: 'Architecture & RFCs', count: 0, status: 'Pending Sync' },
  { id: 'apis', name: 'APIs & Services', count: 0, status: 'Pending Sync' },
  { id: 'infrastructure', name: 'Infrastructure & DevOps', count: 0, status: 'Pending Sync' },
  { id: 'runbooks', name: 'Runbooks & Operations', count: 0, status: 'Pending Sync' },
];

// Create a Forge Resolver instance that maps frontend `invoke('<name>')` calls
// to backend handler functions.
const resolver = new Resolver();

/**
 * Returns the top-level registry summary for the Confluence Global Page shell.
 *
 * Forge automatically attaches request context (such as cloudId, accountId, and
 * extension metadata) on `req.context`. In Phase 1 we return clean placeholder
 * JSON so the UI renders cleanly without needing live API crawls yet.
 */
resolver.define('getRegistryOverview', async () => {
  return {
    status: 'stub',
    phase: 1,
    lastSyncedAt: null,
    totals: {
      indexedPages: 0,
      indexedIssues: 0,
      categories: STUB_CATEGORIES.length,
      duplicateAlerts: 0,
    },
    categories: STUB_CATEGORIES,
    message:
      'Phase 1 shell active. Background crawler and indexing will be enabled in a subsequent phase.',
  };
});

/**
 * Returns registry indexing and duplicate-check status for the current
 * Confluence page opened via the Content Byline item.
 *
 * Optional chaining safely extracts content and space identifiers because
 * different Confluence contexts or local test payloads may omit nested fields.
 */
resolver.define('getPageRegistryStatus', async (req) => {
  const contentId = req?.context?.extension?.content?.id || null;
  const spaceKey = req?.context?.extension?.space?.key || null;

  return {
    status: 'stub',
    phase: 1,
    contentId,
    spaceKey,
    indexed: false,
    category: 'Unclassified',
    potentialDuplicates: [],
    message:
      'Phase 1 shell active. Duplicate detection and indexing are not yet enabled.',
  };
});

// Export the compiled definitions map referenced by `index.handler` in manifest.yml.
export const handler = resolver.getDefinitions();
