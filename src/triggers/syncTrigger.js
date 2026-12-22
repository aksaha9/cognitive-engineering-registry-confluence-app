/**
 * Scheduled trigger handler stub for hourly Cognitive Engineering Registry syncing.
 *
 * IMPORTANT FOR FORGE DEVELOPERS:
 * - Scheduled triggers (`scheduledTrigger` in manifest.yml) execute in the background
 *   WITHOUT an active user context (`context.principal` does not represent a user).
 * - The `event` argument is not populated with user payload data for scheduled triggers.
 * - Forge ignores return values from scheduled triggers at runtime, though returning
 *   a structured status object makes local testing and unit assertions straightforward.
 *
 * @param {object} _event - Unused scheduled trigger event object.
 * @param {object} context - Forge execution context (installation metadata).
 * @returns {Promise<object>} Placeholder sync summary object.
 */
export async function syncRegistry(_event, context) {
  const syncedAt = new Date().toISOString();

  console.log('CER stub scheduledTrigger invoked: cer-hourly-sync-trigger', {
    syncedAt,
    installContext: context?.installContext || null,
  });

  return {
    status: 'stub',
    phase: 1,
    trigger: 'cer-hourly-sync-trigger',
    syncedAt,
    processedPages: 0,
    processedIssues: 0,
    message:
      'Phase 1 shell active. Hourly Confluence and Jira crawler logic is not yet implemented.',
  };
}
