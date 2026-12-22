import { getConfig, getIndex } from '../services/storage.js';
import { runRegistrySync, shouldRunScheduledSync } from '../services/syncService.js';

/**
 * Scheduled trigger handler for `cer-hourly-sync-trigger`.
 *
 * Runs hourly in the background without user context. Before starting a crawl,
 * it checks `cer:config.crawlFrequency` (`hourly` | `daily` | `manual`) so
 * teams can throttle or pause automated syncing without changing `manifest.yml`.
 */
export async function syncRegistry() {
  try {
    const [config, index] = await Promise.all([getConfig(), getIndex()]);
    const decision = shouldRunScheduledSync(config, index);

    if (!decision.shouldRun) {
      console.log('CER scheduledTrigger skipped:', decision.reason);
      return {
        skipped: true,
        reason: decision.reason,
        crawlFrequency: config.crawlFrequency,
        lastSyncedAt: index.lastSyncedAt,
      };
    }

    const result = await runRegistrySync({ reason: 'scheduled-trigger' });
    return {
      skipped: false,
      syncedAt: result.index.lastSyncedAt,
      totals: result.index.totals,
      warnings: result.index.warnings,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown scheduled sync error';
    console.error('CER scheduledTrigger failed:', message);
    return {
      skipped: false,
      error: message,
    };
  }
}
