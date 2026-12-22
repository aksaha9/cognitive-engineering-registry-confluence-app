/**
 * Main backend entry point for the Cognitive Engineering Registry Forge app.
 *
 * Every `function[].handler` in `manifest.yml` resolves relative to `src/`.
 * Re-exporting handlers here keeps `manifest.yml` references simple and organized
 * while separating resolvers, Rovo actions, and scheduled triggers into clear modules.
 */

export { handler } from './resolvers';
export {
  searchRegistry,
  checkDuplicates,
  getCategoryOverview,
} from './actions/registryActions';
export { syncRegistry } from './triggers/syncTrigger';
