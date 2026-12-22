/**
 * Shared constants, default category rules, and factory helpers for the
 * Cognitive Engineering Registry backend.
 *
 * This module intentionally has ZERO Forge imports so it can be reused safely
 * by pure Node.js modules (such as `classifier.js`) and tested directly with
 * `node --test` without mocking the Forge runtime.
 */

export const CONFIG_KEY = 'cer:config';
export const INDEX_KEY = 'cer:index';

export const CRAWL_FREQUENCIES = ['hourly', 'daily', 'manual'];

// MVP safety caps to keep sync execution well within Forge's 25-second resolver
// timeout and keep stored KVS payloads comfortably below the 240 KB value limit.
export const MAX_CONFLUENCE_PAGES = 150;
export const MAX_JIRA_ISSUES = 150;
export const MAX_TITLE_LENGTH = 140;
export const MAX_EXCERPT_LENGTH = 240;
export const MAX_LABELS = 8;
export const MAX_TOKENS = 25;
export const MAX_OVERLAPS = 25;
export const MAX_KVS_BYTES = 220000;

/**
 * Default configurable engineering categories.
 * Admins can edit keywords, add custom categories, or filter spaces/projects
 * via the `saveConfig` resolver (persisted under `cer:config` in Forge KVS).
 */
export const DEFAULT_CATEGORIES = [
  {
    id: 'devops',
    name: 'DevOps',
    keywords: [
      'devops',
      'ci/cd',
      'pipeline',
      'terraform',
      'docker',
      'kubernetes',
      'helm',
      'deploy',
      'deployment',
      'github actions',
      'jenkins',
      'gitops',
      'argocd',
      'build pipeline',
      'release pipeline',
    ],
  },
  {
    id: 'devsecops',
    name: 'DevSecOps',
    keywords: [
      'devsecops',
      'sast',
      'dast',
      'sbom',
      'supply chain',
      'trivy',
      'sonarqube',
      'compliance pipeline',
      'policy as code',
      'secrets scanning',
      'opa',
      'container security',
      'image scanning',
    ],
  },
  {
    id: 'security-engineering',
    name: 'Security Engineering',
    keywords: [
      'security',
      'authentication',
      'oauth',
      'jwt',
      'rbac',
      'encryption',
      'vulnerability',
      'threat model',
      'zero trust',
      'pen test',
      'pentest',
      'iam',
      'audit',
      'sso',
      'saml',
      'mfa',
    ],
  },
  {
    id: 'cloud-ops',
    name: 'Cloud Ops',
    keywords: [
      'cloud',
      'cloudops',
      'aws',
      'gcp',
      'azure',
      'cloudwatch',
      'ec2',
      's3',
      'lambda',
      'vpc',
      'cloudfront',
      'incident',
      'on-call',
      'runbook',
      'observability',
      'sre',
      'autoscaling',
      'slo',
      'alerting',
    ],
  },
  {
    id: 'engineering',
    name: 'Engineering',
    keywords: [
      'engineering',
      'architecture',
      'rfc',
      'adr',
      'api',
      'microservice',
      'backend',
      'database',
      'schema',
      'sdk',
      'design doc',
      'migration',
      'performance',
      'rest',
      'graphql',
    ],
  },
  {
    id: 'mobile',
    name: 'Mobile',
    keywords: [
      'mobile',
      'mobile app',
      'mobl',
      'mobile dev',
      'ios',
      'android',
      'swift',
      'kotlin',
      'react native',
      'flutter',
      'app store',
      'play store',
      'push notification',
      'mobile sdk',
      'xcode',
      'gradle',
    ],
  },
  {
    id: 'web',
    name: 'Web',
    keywords: [
      'web',
      'web app',
      'website',
      'react',
      'typescript',
      'frontend',
      'css',
      'html',
      'browser',
      'nextjs',
      'webpack',
      'vite',
      'accessibility',
      'web vitals',
      'ui kit',
      'dom',
      'spa',
    ],
  },
  {
    id: 'system-engineering',
    name: 'System Engineering',
    keywords: [
      'systems',
      'system engineering',
      'linux',
      'kernel',
      'networking',
      'distributed systems',
      'grpc',
      'tcp',
      'storage engine',
      'memory',
      'concurrency',
      'low latency',
      'embedded',
      'firmware',
      'protocol',
    ],
  },
];

/**
 * Returns a fresh copy of the default configuration object for `cer:config`.
 * Deep-cloning arrays prevents accidental mutation of shared constants.
 */
export function createDefaultConfig() {
  return {
    categories: DEFAULT_CATEGORIES.map((category) => ({
      id: category.id,
      name: category.name,
      keywords: [...category.keywords],
    })),
    confluenceSpaces: [],
    jiraProjects: [],
    crawlFrequency: 'hourly',
    updatedAt: null,
  };
}

/**
 * Returns an empty `RegistryIndex` matching the Phase 2 data contract.
 */
export function createEmptyIndex() {
  return {
    version: 2,
    lastSyncedAt: null,
    items: [],
    totals: {
      totalItems: 0,
      indexedPages: 0,
      indexedIssues: 0,
      categories: 0,
      duplicateAlerts: 0,
    },
    categorySummary: [],
    overlaps: [],
    warnings: [],
  };
}
