/**
 * Pure, deterministic classification, sub-topic clustering, duplicate/overlap
 * detection, and search engine for Cognitive Engineering Registry.
 *
 * This module has ZERO Forge or third-party dependencies so it executes cleanly
 * in Forge Node.js 24 resolvers and in native `node --test` unit tests.
 */

import { DEFAULT_CATEGORIES, MAX_OVERLAPS } from './defaults.js';

/**
 * Common English stop words plus generic engineering/Atlassian noise words
 * that should not drive clustering, search ranking, or similarity scoring.
 */
export const STOP_WORDS = new Set([
  // Common English stop words
  'a',
  'about',
  'above',
  'after',
  'all',
  'also',
  'an',
  'and',
  'any',
  'are',
  'as',
  'at',
  'be',
  'because',
  'been',
  'before',
  'being',
  'below',
  'between',
  'both',
  'but',
  'by',
  'can',
  'could',
  'did',
  'do',
  'does',
  'done',
  'during',
  'each',
  'etc',
  'few',
  'for',
  'from',
  'get',
  'got',
  'had',
  'has',
  'have',
  'having',
  'he',
  'her',
  'here',
  'hers',
  'him',
  'his',
  'how',
  'if',
  'in',
  'into',
  'is',
  'it',
  'its',
  'just',
  'may',
  'me',
  'might',
  'more',
  'most',
  'my',
  'no',
  'nor',
  'not',
  'now',
  'of',
  'on',
  'one',
  'only',
  'or',
  'other',
  'our',
  'ours',
  'out',
  'over',
  'own',
  'per',
  'same',
  'she',
  'should',
  'so',
  'some',
  'such',
  'than',
  'that',
  'the',
  'their',
  'theirs',
  'them',
  'then',
  'there',
  'these',
  'they',
  'this',
  'those',
  'through',
  'to',
  'too',
  'under',
  'until',
  'up',
  'very',
  'via',
  'was',
  'we',
  'were',
  'what',
  'when',
  'where',
  'which',
  'while',
  'who',
  'whom',
  'why',
  'will',
  'with',
  'would',
  'you',
  'your',
  'yours',
  // Generic engineering & Atlassian noise words
  'add',
  'added',
  'adding',
  'based',
  'bug',
  'confluence',
  'create',
  'created',
  'creating',
  'doc',
  'docs',
  'document',
  'documentation',
  'ensure',
  'epic',
  'fix',
  'fixed',
  'fixing',
  'guide',
  'guides',
  'issue',
  'issues',
  'jira',
  'make',
  'need',
  'needed',
  'needs',
  'new',
  'note',
  'notes',
  'overview',
  'page',
  'pages',
  'run',
  'running',
  'set',
  'setup',
  'step',
  'steps',
  'story',
  'subtask',
  'task',
  'ticket',
  'tickets',
  'update',
  'updated',
  'updating',
  'use',
  'used',
  'using',
  'work',
  'working',
  // HTML entity remnants
  'rsquo',
  'lsquo',
  'ldquo',
  'rdquo',
  'nbsp',
  'mdash',
  'ndash',
  'hellip',
  'amp',
  'quot',
  'apos',
  'bull',
  'middot',
  // Generic filler words
  'details',
  'detail',
  'general',
  'describe',
  'description',
  'untitled',
  'summary',
  'section',
  'example',
  'examples',
  'template',
  'draft',
  'list',
  'version',
  'item',
  'items',
  'info',
  'information',
  'content',
  'requirements',
  'requirement',
  'getting',
  'started',
  'welcome',
  'home',
  'sample',
  'misc',
  'various',
  'todo',
  'tbd',
]);

/**
 * Meaningful 2-character technical acronyms retained during tokenization.
 */
export const SHORT_TECH_TOKENS = new Set([
  's3',
  'ui',
  'ux',
  'db',
  'qa',
  'os',
  'ip',
  'vm',
  'go',
  'ai',
  'ml',
]);

/**
 * Canonical casing map for common engineering acronyms and branded tech terms
 * when formatting human-readable sub-topic labels.
 */
const TECH_TERM_CASE = {
  adr: 'ADR',
  api: 'API',
  argocd: 'ArgoCD',
  aws: 'AWS',
  cdn: 'CDN',
  'ci/cd': 'CI/CD',
  cloudfront: 'CloudFront',
  cloudwatch: 'CloudWatch',
  css: 'CSS',
  dast: 'DAST',
  devops: 'DevOps',
  devsecops: 'DevSecOps',
  dns: 'DNS',
  dom: 'DOM',
  ec2: 'EC2',
  gcp: 'GCP',
  github: 'GitHub',
  graphql: 'GraphQL',
  grpc: 'GRPC',
  html: 'HTML',
  http: 'HTTP',
  https: 'HTTPS',
  iam: 'IAM',
  ios: 'iOS',
  javascript: 'JavaScript',
  jwt: 'JWT',
  k8s: 'K8s',
  mfa: 'MFA',
  nextjs: 'Next.js',
  nosql: 'NoSQL',
  oauth: 'OAuth',
  oauth2: 'OAuth2',
  'on-call': 'On-Call',
  opa: 'OPA',
  rbac: 'RBAC',
  rest: 'REST',
  rfc: 'RFC',
  s3: 'S3',
  saml: 'SAML',
  sast: 'SAST',
  sbom: 'SBOM',
  sdk: 'SDK',
  sla: 'SLA',
  sli: 'SLI',
  slo: 'SLO',
  sonarqube: 'SonarQube',
  spa: 'SPA',
  sql: 'SQL',
  sre: 'SRE',
  ssl: 'SSL',
  sso: 'SSO',
  tcp: 'TCP',
  tls: 'TLS',
  typescript: 'TypeScript',
  udp: 'UDP',
  ui: 'UI',
  ux: 'UX',
  vpc: 'VPC',
  xcode: 'Xcode',
};

/**
 * Deterministic locale-independent string comparator for stable sorting.
 */
function compareStrings(a, b) {
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

/**
 * Escapes special regex metacharacters in a literal keyword string.
 */
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Normalizes a string to lowercase with collapsed single spaces for phrase matching.
 */
function normalizeText(value) {
  if (typeof value !== 'string') {
    return '';
  }
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Extracts items array from either a `RegistryIndex` object or a raw array.
 */
function extractItems(index) {
  if (Array.isArray(index)) {
    return index;
  }
  if (index && Array.isArray(index.items)) {
    return index.items;
  }
  return [];
}

/**
 * Normalizes a label input (array or string) into an array of clean strings.
 */
function normalizeLabels(labels) {
  if (Array.isArray(labels)) {
    return labels.map((label) => String(label || '').trim()).filter(Boolean);
  }
  if (typeof labels === 'string' && labels.trim().length > 0) {
    return [labels.trim()];
  }
  return [];
}

/**
 * Converts text into normalized, meaningful engineering tokens.
 *
 * - Strips raw HTML entities and possessive `'s` suffixes
 * - Lowercases text
 * - Preserves `ci/cd` and meaningful hyphenated terms such as `on-call` or `zero-trust`
 * - Splits other slashes/underscores and strips surrounding punctuation
 * - Removes `STOP_WORDS` and tokens shorter than 3 characters (keeping `SHORT_TECH_TOKENS` like `s3`, `ui`, etc.)
 *
 * @param {string} text
 * @returns {string[]}
 */
export function tokenize(text) {
  if (typeof text !== 'string' || text.trim().length === 0) {
    return [];
  }

  // Strip raw HTML entities and possessive suffixes before normalizing separators.
  // Protect `ci/cd` before breaking other slashes (like `aws/gcp` or `ui/ux`) and underscores.
  const prepared = text
    .replace(/&[a-zA-Z]{2,12};/g, ' ')
    .replace(/&#x?[0-9a-fA-F]+;/g, ' ')
    .replace(/['\u2019]s\b/gi, '')
    .toLowerCase()
    .replace(/\bci\s*\/\s*cd\b/g, ' ci/cd ')
    .replace(/[_/]+/g, (match, offset, full) => {
      // Keep the slash inside our protected `ci/cd` token intact.
      if (match === '/' && full.slice(Math.max(0, offset - 2), offset + 3) === 'ci/cd') {
        return '/';
      }
      return ' ';
    });

  const rawTokens = prepared.match(/ci\/cd|[a-z0-9]+(?:-[a-z0-9]+)*/g) || [];

  return rawTokens.filter(
    (token) => (token.length >= 3 || SHORT_TECH_TOKENS.has(token)) && !STOP_WORDS.has(token),
  );
}

/**
 * Returns the top `limit` tokens ordered by frequency descending,
 * tie-breaking alphabetically for deterministic output.
 *
 * @param {string} text
 * @param {number} [limit=25]
 * @returns {string[]}
 */
export function extractTopTokens(text, limit = 25) {
  if (limit <= 0) {
    return [];
  }

  const tokens = tokenize(text);
  if (tokens.length === 0) {
    return [];
  }

  const counts = new Map();
  for (const token of tokens) {
    counts.set(token, (counts.get(token) || 0) + 1);
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || compareStrings(a[0], b[0]))
    .slice(0, limit)
    .map(([token]) => token);
}

/**
 * Tests whether a keyword or multi-word phrase appears in normalized text
 * using alphanumeric word boundaries so short tokens (`api`, `s3`, `ci/cd`)
 * do not falsely match substrings inside unrelated words (`fastapi`, `aws3`).
 */
function matchesKeyword(normalizedFieldText, keyword) {
  if (!normalizedFieldText) {
    return false;
  }

  const normalizedKeyword = normalizeText(String(keyword || ''));
  if (!normalizedKeyword) {
    return false;
  }

  const phrasePattern = normalizedKeyword
    .split(/\s+/)
    .map((part) => escapeRegExp(part))
    .join('\\s+');

  const regex = new RegExp(`(?<![a-z0-9])${phrasePattern}(?![a-z0-9])`);
  return regex.test(normalizedFieldText);
}

/**
 * Classifies a Confluence page or Jira issue into the highest-scoring category
 * using weighted keyword matching across title, labels, space/project, and body.
 *
 * @param {object} item
 * @param {Array<object>} [categories=DEFAULT_CATEGORIES]
 * @returns {{ category: string, score: number, matchedKeywords: string[] }}
 */
export function classifyItem(item, categories = DEFAULT_CATEGORIES) {
  const safeItem = item && typeof item === 'object' ? item : {};
  const rules = Array.isArray(categories) ? categories : DEFAULT_CATEGORIES;

  if (rules.length === 0) {
    return { category: 'Uncategorized', score: 0, matchedKeywords: [] };
  }

  const titleText = normalizeText(safeItem.title || '');
  const labelStrings = normalizeLabels(safeItem.labels).map((label) => normalizeText(label));
  const spaceText = normalizeText(`${safeItem.spaceOrProject || ''} ${safeItem.spaceName || ''}`);
  const bodyText = normalizeText(safeItem.fullText || safeItem.excerpt || '');

  let bestCategory = 'Uncategorized';
  let bestScore = 0;
  let bestMatchedKeywords = [];

  for (const rule of rules) {
    if (!rule || !rule.name || !Array.isArray(rule.keywords)) {
      continue;
    }

    let score = 0;
    const matchedKeywords = [];
    const seenKeywords = new Set();

    for (const rawKeyword of rule.keywords) {
      const keyword = String(rawKeyword || '').trim();
      const keywordKey = keyword.toLowerCase();
      if (!keywordKey || seenKeywords.has(keywordKey)) {
        continue;
      }

      let keywordScore = 0;
      if (matchesKeyword(titleText, keywordKey)) {
        keywordScore += 4.0;
      }
      if (labelStrings.some((labelText) => matchesKeyword(labelText, keywordKey))) {
        keywordScore += 3.0;
      }
      if (matchesKeyword(spaceText, keywordKey)) {
        keywordScore += 2.5;
      }
      if (matchesKeyword(bodyText, keywordKey)) {
        keywordScore += 1.0;
      }

      if (keywordScore > 0) {
        seenKeywords.add(keywordKey);
        score += keywordScore;
        matchedKeywords.push(keyword);
      }
    }

    const isBetterScore = score > bestScore;
    const isTieWithMoreKeywords =
      score > 0 && score === bestScore && matchedKeywords.length > bestMatchedKeywords.length;

    if (isBetterScore || isTieWithMoreKeywords) {
      bestCategory = rule.name;
      bestScore = score;
      bestMatchedKeywords = matchedKeywords;
    }
  }

  if (bestScore <= 0) {
    return { category: 'Uncategorized', score: 0, matchedKeywords: [] };
  }

  return {
    category: bestCategory,
    score: Math.round(bestScore * 100) / 100,
    matchedKeywords: bestMatchedKeywords,
  };
}

/**
 * Formats a normalized unigram or bigram token into human-readable Title Case
 * while preserving well-known technical acronyms and product casing.
 */
function formatSubTopic(term) {
  return term
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      if (TECH_TERM_CASE[word]) {
        return TECH_TERM_CASE[word];
      }
      if (word.includes('-')) {
        return word
          .split('-')
          .map((part) => TECH_TERM_CASE[part] || (part.charAt(0).toUpperCase() + part.slice(1)))
          .join('-');
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

/**
 * Extracts adjacent non-stopword bigrams from an ordered array of tokens.
 */
function extractBigrams(tokens) {
  const bigrams = [];
  for (let i = 0; i < tokens.length - 1; i += 1) {
    if (tokens[i] !== tokens[i + 1]) {
      bigrams.push(`${tokens[i]} ${tokens[i + 1]}`);
    }
  }
  return bigrams;
}

/**
 * Assigns each item a human-readable `subTopic` by clustering shared bigrams
 * and unigrams within its `category`. Pure: returns shallow-cloned items.
 *
 * @param {Array<object>} items
 * @returns {Array<object>}
 */
export function clusterSubTopics(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return [];
  }

  const cloned = items.map((item) => ({ ...item, subTopic: 'General' }));
  const groups = new Map();

  for (let i = 0; i < cloned.length; i += 1) {
    const category = cloned[i].category || 'Uncategorized';
    if (!groups.has(category)) {
      groups.set(category, []);
    }
    groups.get(category).push(i);
  }

  for (const [category, indices] of groups.entries()) {
    if (indices.length < 2) {
      continue;
    }

    const categoryWords = new Set(tokenize(category));
    const bigramDocFreq = new Map();
    const unigramDocFreq = new Map();
    const itemFeatures = new Map();

    for (const idx of indices) {
      const item = cloned[idx];
      const titleTokens = tokenize(item.title || '');
      const perLabelTokens = normalizeLabels(item.labels).map((label) => tokenize(label));
      const labelTokenSet = new Set(perLabelTokens.flat());
      const titleTokenSet = new Set(titleTokens);

      const storedTokens = Array.isArray(item.tokens)
        ? item.tokens
            .map((t) => String(t || '').toLowerCase())
            .filter((t) => (t.length >= 3 || SHORT_TECH_TOKENS.has(t)) && !STOP_WORDS.has(t))
        : tokenize(item.excerpt || '');

      const titleBigrams = new Set(extractBigrams(titleTokens));
      const labelBigrams = new Set();
      for (const lblTokens of perLabelTokens) {
        for (const bg of extractBigrams(lblTokens)) {
          labelBigrams.add(bg);
        }
      }

      const allItemBigrams = new Set([...titleBigrams, ...labelBigrams]);
      const allItemUnigrams = new Set([...titleTokenSet, ...labelTokenSet, ...storedTokens]);

      for (const bg of allItemBigrams) {
        bigramDocFreq.set(bg, (bigramDocFreq.get(bg) || 0) + 1);
      }
      for (const ug of allItemUnigrams) {
        unigramDocFreq.set(ug, (unigramDocFreq.get(ug) || 0) + 1);
      }

      itemFeatures.set(idx, {
        titleBigrams,
        labelBigrams,
        titleTokenSet,
        labelTokenSet,
        allItemBigrams,
        allItemUnigrams,
      });
    }

    for (const idx of indices) {
      const features = itemFeatures.get(idx);
      const candidates = [];

      for (const bg of features.allItemBigrams) {
        const df = bigramDocFreq.get(bg) || 0;
        if (df >= 2) {
          const inTitle = features.titleBigrams.has(bg);
          const score = df * 2.5 + (inTitle ? 3.0 : 1.5);
          candidates.push({ term: bg, score, isBigram: true, df });
        }
      }

      for (const ug of features.allItemUnigrams) {
        const df = unigramDocFreq.get(ug) || 0;
        if (df >= 2) {
          const inTitle = features.titleTokenSet.has(ug);
          const inLabels = features.labelTokenSet.has(ug);
          const baseWeight = inTitle ? 2.0 : inLabels ? 1.5 : 0.5;
          // Slightly down-weight generic words that echo the parent category name
          // when a more specific shared term is available.
          const categoryPenalty = categoryWords.has(ug) ? 0.4 : 1.0;
          const score = (df * 1.5 + baseWeight) * categoryPenalty;
          candidates.push({ term: ug, score, isBigram: false, df });
        }
      }

      if (candidates.length === 0) {
        cloned[idx].subTopic = 'General';
        continue;
      }

      candidates.sort(
        (a, b) =>
          b.score - a.score ||
          Number(b.isBigram) - Number(a.isBigram) ||
          b.df - a.df ||
          compareStrings(a.term, b.term),
      );

      cloned[idx].subTopic = formatSubTopic(candidates[0].term);
    }
  }

  return cloned;
}

/**
 * Aggregates indexed items by category into `CategorySummary[]` with
 * Confluence vs. Jira counts and sorted `subTopics`.
 *
 * When `configuredCategories` is supplied, every configured category is
 * guaranteed to appear in the returned summary even when it has `0` matching
 * items. `Uncategorized` is included ONLY when its count > 0 and is always
 * placed at the very end.
 *
 * @param {Array<object>} items
 * @param {Array<object>} [configuredCategories=[]]
 * @returns {Array<{ name: string, count: number, confluenceCount: number, jiraCount: number, subTopics: Array<{ name: string, count: number }> }>}
 */
export function buildCategorySummary(items, configuredCategories = []) {
  const safeItems = Array.isArray(items) ? items : [];
  const safeConfigured = Array.isArray(configuredCategories) ? configuredCategories : [];

  if (safeItems.length === 0 && safeConfigured.length === 0) {
    return [];
  }

  const categoriesMap = new Map();

  // Pre-seed every configured category so 0-match categories stay visible.
  for (const rule of safeConfigured) {
    const ruleName = typeof rule === 'string' ? rule.trim() : String(rule?.name || '').trim();
    if (!ruleName || ruleName === 'Uncategorized' || categoriesMap.has(ruleName)) {
      continue;
    }

    categoriesMap.set(ruleName, {
      name: ruleName,
      count: 0,
      confluenceCount: 0,
      jiraCount: 0,
      subTopicCounts: new Map(),
    });
  }

  for (const item of safeItems) {
    const categoryName = item?.category || 'Uncategorized';
    const subTopicName = item?.subTopic || 'General';

    if (!categoriesMap.has(categoryName)) {
      categoriesMap.set(categoryName, {
        name: categoryName,
        count: 0,
        confluenceCount: 0,
        jiraCount: 0,
        subTopicCounts: new Map(),
      });
    }

    const bucket = categoriesMap.get(categoryName);
    bucket.count += 1;
    if (item?.type === 'confluence') {
      bucket.confluenceCount += 1;
    } else if (item?.type === 'jira') {
      bucket.jiraCount += 1;
    }

    bucket.subTopicCounts.set(subTopicName, (bucket.subTopicCounts.get(subTopicName) || 0) + 1);
  }

  return Array.from(categoriesMap.values())
    .filter((bucket) => bucket.name !== 'Uncategorized' || bucket.count > 0)
    .map((bucket) => ({
      name: bucket.name,
      count: bucket.count,
      confluenceCount: bucket.confluenceCount,
      jiraCount: bucket.jiraCount,
      subTopics: Array.from(bucket.subTopicCounts.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || compareStrings(a.name, b.name)),
    }))
    .sort((a, b) => {
      if (a.name === 'Uncategorized' && b.name !== 'Uncategorized') {
        return 1;
      }
      if (b.name === 'Uncategorized' && a.name !== 'Uncategorized') {
        return -1;
      }
      return b.count - a.count || compareStrings(a.name, b.name);
    });
}

/**
 * Maps a 0..100 similarity score to the strict risk level and recommendation.
 */
function classifyRiskFromScore(score) {
  if (score >= 60) {
    return { riskLevel: 'High', recommendation: 'Edit Existing' };
  }
  if (score >= 30) {
    return { riskLevel: 'Medium', recommendation: 'Create Complementary' };
  }
  return { riskLevel: 'Low', recommendation: 'Safe to Create' };
}

/**
 * Builds normalized token representations and field-weighted term frequencies
 * for a document or query so both `findRelatedItems` and `detectOverlaps`
 * share the exact same similarity engine.
 */
function buildDocumentFeatures({ title = '', labels = [], body = '', storedTokens = [] }) {
  const titleTokens = tokenize(title);
  const labelText = normalizeLabels(labels).join(' ');
  const labelTokens = tokenize(labelText);
  const bodyTokens = tokenize(body);
  const cleanStoredTokens = Array.isArray(storedTokens)
    ? storedTokens
        .map((token) => String(token || '').toLowerCase())
        .filter((token) => (token.length >= 3 || SHORT_TECH_TOKENS.has(token)) && !STOP_WORDS.has(token))
    : [];

  const titleSet = new Set(titleTokens);
  const labelSet = new Set(labelTokens);
  const bodySet = new Set([...bodyTokens, ...cleanStoredTokens]);
  const allSet = new Set([...titleSet, ...labelSet, ...bodySet]);

  // Field-weighted term frequency for TF-IDF cosine similarity.
  const tf = new Map();
  for (const token of titleTokens) {
    tf.set(token, (tf.get(token) || 0) + 2.0);
  }
  for (const token of labelTokens) {
    tf.set(token, (tf.get(token) || 0) + 1.5);
  }
  for (const token of bodyTokens) {
    tf.set(token, (tf.get(token) || 0) + 1.0);
  }
  // Include stored tokens that were not already captured from excerpt/title/labels
  // (e.g. terms from fullText that were trimmed from excerpt).
  const capturedSet = new Set([...titleTokens, ...labelTokens, ...bodyTokens]);
  for (const token of cleanStoredTokens) {
    if (!capturedSet.has(token)) {
      tf.set(token, (tf.get(token) || 0) + 1.0);
    }
  }

  return {
    normalizedTitle: normalizeText(title),
    titleTokens,
    titleSet,
    labelSet,
    allSet,
    tf,
  };
}

/**
 * Computes corpus-wide smooth IDF map across indexed document feature objects.
 */
function computeCorpusIdf(itemFeaturesList) {
  const docCount = itemFeaturesList.length;
  const df = new Map();

  for (const features of itemFeaturesList) {
    for (const token of features.allSet) {
      df.set(token, (df.get(token) || 0) + 1);
    }
  }

  const idf = new Map();
  for (const [token, count] of df.entries()) {
    // Smooth IDF ensures terms remain > 0 even in small 2-3 item corpora.
    idf.set(token, Math.log((docCount + 1) / (count + 1)) + 1);
  }
  return { idf, defaultIdf: Math.log(docCount + 1) + 1 };
}

/**
 * Computes TF-IDF cosine similarity in [0, 1] between two feature objects.
 */
function computeTfIdfCosine(featuresA, featuresB, idfInfo) {
  const { idf, defaultIdf } = idfInfo;

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (const [term, tfA] of featuresA.tf.entries()) {
    const weight = tfA * (idf.get(term) || defaultIdf);
    normA += weight * weight;
    const tfB = featuresB.tf.get(term);
    if (tfB) {
      const weightB = tfB * (idf.get(term) || defaultIdf);
      dotProduct += weight * weightB;
    }
  }

  for (const [term, tfB] of featuresB.tf.entries()) {
    const weightB = tfB * (idf.get(term) || defaultIdf);
    normB += weightB * weightB;
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }

  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Computes weighted Jaccard similarity in [0, 1] over combined token sets,
 * assigning higher weight to terms present in titles or labels.
 */
function computeWeightedJaccard(featuresA, featuresB) {
  const union = new Set([...featuresA.allSet, ...featuresB.allSet]);
  if (union.size === 0) {
    return 0;
  }

  let sharedWeight = 0;
  let totalWeight = 0;

  for (const term of union) {
    const inA = featuresA.allSet.has(term);
    const inB = featuresB.allSet.has(term);
    const inTitle = featuresA.titleSet.has(term) || featuresB.titleSet.has(term);
    const inLabel = featuresA.labelSet.has(term) || featuresB.labelSet.has(term);

    const weight = inTitle ? 2.0 : inLabel ? 1.5 : 1.0;
    totalWeight += weight;
    if (inA && inB) {
      sharedWeight += weight;
    }
  }

  return totalWeight === 0 ? 0 : sharedWeight / totalWeight;
}

/**
 * Computes similarity score (0..100 integer) and matched/shared terms between
 * two document feature objects using TF-IDF cosine, weighted Jaccard, and
 * title-token / substring overlap.
 */
function scoreFeaturePair(featuresA, featuresB, idfInfo) {
  const sharedTerms = [];
  for (const term of featuresA.allSet) {
    if (featuresB.allSet.has(term)) {
      sharedTerms.push(term);
    }
  }

  if (sharedTerms.length === 0) {
    return { score: 0, sharedTerms: [] };
  }

  const tfidfCosine = computeTfIdfCosine(featuresA, featuresB, idfInfo);
  const weightedJaccard = computeWeightedJaccard(featuresA, featuresB);

  // Title token overlap (Jaccard over title token sets)
  let titleTokenJaccard = 0;
  let titleSharedCount = 0;
  if (featuresA.titleSet.size > 0 && featuresB.titleSet.size > 0) {
    const titleUnion = new Set([...featuresA.titleSet, ...featuresB.titleSet]);
    for (const term of featuresA.titleSet) {
      if (featuresB.titleSet.has(term)) {
        titleSharedCount += 1;
      }
    }
    titleTokenJaccard = titleSharedCount / titleUnion.size;
  }

  // Exact/near-exact title substring boost so near-duplicate titles score >= 60.
  let titleSubstringBoost = 0;
  const titleA = featuresA.normalizedTitle;
  const titleB = featuresB.normalizedTitle;
  if (titleA.length >= 6 && titleB.length >= 6 && titleSharedCount >= 2) {
    if (titleA.includes(titleB) || titleB.includes(titleA)) {
      const lengthRatio = Math.min(titleA.length, titleB.length) / Math.max(titleA.length, titleB.length);
      titleSubstringBoost = Math.min(0.25, 0.2 * lengthRatio + 0.05);
    }
  } else if (
    featuresA.titleSet.size === 1 &&
    featuresB.titleSet.size === 1 &&
    titleSharedCount === 1
  ) {
    titleSubstringBoost = 0.2;
  }

  const combined =
    0.45 * tfidfCosine +
    0.3 * weightedJaccard +
    0.25 * titleTokenJaccard +
    titleSubstringBoost;

  const score = Math.max(0, Math.min(100, Math.round(combined * 100)));

  // Sort shared terms deterministically by corpus IDF descending, then alphabetically.
  const { idf, defaultIdf } = idfInfo;
  sharedTerms.sort(
    (a, b) => (idf.get(b) || defaultIdf) - (idf.get(a) || defaultIdf) || compareStrings(a, b),
  );

  return { score, sharedTerms: sharedTerms.slice(0, 12) };
}

/**
 * Finds related or potentially duplicate Confluence pages and Jira issues
 * in the registry index for a draft title/body or free-text query.
 *
 * @param {string|{ title?: string, text?: string, excerpt?: string, labels?: string[] }} inputText
 * @param {object|Array<object>} index
 * @param {object} [options]
 * @returns {Array<object>}
 */
export function findRelatedItems(inputText, index, options = {}) {
  const {
    excludeId = null,
    limit = 8,
    minScore = 10,
    title: optionTitle = '',
    labels: optionLabels = [],
  } = options || {};

  const items = extractItems(index);
  if (items.length === 0 || limit <= 0) {
    return [];
  }

  let rawTitle = typeof optionTitle === 'string' ? optionTitle : '';
  let rawBody = '';
  let rawLabels = normalizeLabels(optionLabels);

  if (typeof inputText === 'string') {
    rawBody = inputText;
    // When callers pass a short string without an explicit title option, also
    // treat it as the title signal so title-to-title duplicate checks work cleanly.
    if (!rawTitle && tokenize(inputText).length <= 12) {
      rawTitle = inputText;
    }
  } else if (inputText && typeof inputText === 'object') {
    rawTitle = typeof inputText.title === 'string' && inputText.title.trim() ? inputText.title : rawTitle;
    rawBody =
      (typeof inputText.text === 'string' && inputText.text) ||
      (typeof inputText.excerpt === 'string' && inputText.excerpt) ||
      '';
    if (Array.isArray(inputText.labels) || typeof inputText.labels === 'string') {
      rawLabels = [...new Set([...rawLabels, ...normalizeLabels(inputText.labels)])];
    }
  }

  const queryFeatures = buildDocumentFeatures({
    title: rawTitle,
    labels: rawLabels,
    body: rawBody,
  });

  if (queryFeatures.allSet.size === 0) {
    return [];
  }

  const itemFeaturesList = items.map((item) =>
    buildDocumentFeatures({
      title: item?.title || '',
      labels: item?.labels || [],
      body: item?.fullText || item?.excerpt || '',
      storedTokens: item?.tokens || [],
    }),
  );

  const idfInfo = computeCorpusIdf(itemFeaturesList);
  const matches = [];

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (!item || (excludeId && item.id === excludeId)) {
      continue;
    }

    const { score, sharedTerms } = scoreFeaturePair(queryFeatures, itemFeaturesList[i], idfInfo);
    if (score < minScore) {
      continue;
    }

    const { riskLevel, recommendation } = classifyRiskFromScore(score);
    matches.push({
      id: item.id,
      sourceId: item.sourceId,
      type: item.type,
      title: item.title || '',
      url: item.url || '',
      spaceOrProject: item.spaceOrProject || '',
      category: item.category || 'Uncategorized',
      subTopic: item.subTopic || 'General',
      excerpt: item.excerpt || '',
      score,
      riskLevel,
      recommendation,
      matchedTerms: sharedTerms,
    });
  }

  matches.sort((a, b) => b.score - a.score || compareStrings(a.title, b.title));
  return matches.slice(0, limit);
}

/**
 * Summarizes overall duplicate risk from the top match returned by `findRelatedItems`.
 *
 * @param {Array<object>} matches
 * @returns {{ riskLevel: 'High'|'Medium'|'Low', recommendation: 'Edit Existing'|'Create Complementary'|'Safe to Create', topScore: number }}
 */
export function summarizeDuplicateRisk(matches) {
  if (!Array.isArray(matches) || matches.length === 0) {
    return {
      riskLevel: 'Low',
      recommendation: 'Safe to Create',
      topScore: 0,
    };
  }

  const topScore = typeof matches[0]?.score === 'number' ? matches[0].score : 0;
  const { riskLevel, recommendation } = classifyRiskFromScore(topScore);
  return {
    riskLevel,
    recommendation,
    topScore,
  };
}

/**
 * Detects overlapping or near-duplicate item pairs across the entire index.
 * Evaluates unique pairs `(i < j)` using the same similarity logic as `findRelatedItems`.
 *
 * @param {object|Array<object>} index
 * @param {object} [options]
 * @returns {Array<object>}
 */
export function detectOverlaps(index, options = {}) {
  const { threshold = 35, maxPairs = MAX_OVERLAPS } = options || {};
  const items = extractItems(index);

  if (items.length < 2 || maxPairs <= 0) {
    return [];
  }

  const itemFeaturesList = items.map((item) =>
    buildDocumentFeatures({
      title: item?.title || '',
      labels: item?.labels || [],
      body: item?.fullText || item?.excerpt || '',
      storedTokens: item?.tokens || [],
    }),
  );

  const idfInfo = computeCorpusIdf(itemFeaturesList);
  const pairs = [];

  for (let i = 0; i < items.length; i += 1) {
    const itemA = items[i];
    if (!itemA) {
      continue;
    }

    for (let j = i + 1; j < items.length; j += 1) {
      const itemB = items[j];
      if (!itemB || (itemA.id && itemB.id && itemA.id === itemB.id)) {
        continue;
      }

      const { score, sharedTerms } = scoreFeaturePair(
        itemFeaturesList[i],
        itemFeaturesList[j],
        idfInfo,
      );

      if (score < threshold) {
        continue;
      }

      const { riskLevel } = classifyRiskFromScore(score);
      pairs.push({
        itemA: {
          id: itemA.id,
          type: itemA.type,
          title: itemA.title || '',
          url: itemA.url || '',
          spaceOrProject: itemA.spaceOrProject || '',
          category: itemA.category || 'Uncategorized',
        },
        itemB: {
          id: itemB.id,
          type: itemB.type,
          title: itemB.title || '',
          url: itemB.url || '',
          spaceOrProject: itemB.spaceOrProject || '',
          category: itemB.category || 'Uncategorized',
        },
        score,
        riskLevel,
        sharedTerms,
      });
    }
  }

  pairs.sort(
    (a, b) =>
      b.score - a.score ||
      compareStrings(String(a.itemA.id || ''), String(b.itemA.id || '')) ||
      compareStrings(String(a.itemB.id || ''), String(b.itemB.id || '')),
  );

  return pairs.slice(0, maxPairs);
}

/**
 * Parses an ISO date string into epoch milliseconds (0 when missing/invalid).
 */
function toTimestamp(value) {
  if (!value) {
    return 0;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Searches indexed Confluence pages and Jira issues with optional category and
 * source type filters, ranking keyword matches across title, labels, excerpt,
 * and stored tokens.
 *
 * @param {string} query
 * @param {object|Array<object>} index
 * @param {object} [options]
 * @returns {Array<object>}
 */
export function searchIndexItems(query, index, options = {}) {
  const { category = null, type = null, limit = 20 } = options || {};
  const items = extractItems(index);

  if (items.length === 0 || limit <= 0) {
    return [];
  }

  const normalizedCategory =
    typeof category === 'string' && category.trim().length > 0 ? category.trim().toLowerCase() : null;
  const normalizedType =
    typeof type === 'string' && type.trim().length > 0 ? type.trim().toLowerCase() : null;

  const filtered = items.filter((item) => {
    if (!item) {
      return false;
    }
    if (normalizedCategory && normalizedCategory !== 'all') {
      const itemCategory = String(item.category || '').toLowerCase();
      if (itemCategory !== normalizedCategory) {
        return false;
      }
    }
    if (normalizedType && normalizedType !== 'all') {
      const itemType = String(item.type || '').toLowerCase();
      if (itemType !== normalizedType) {
        return false;
      }
    }
    return true;
  });

  const rawQuery = normalizeText(typeof query === 'string' ? query : '');

  if (!rawQuery) {
    return filtered
      .map((item) => ({ ...item, matchScore: 0 }))
      .sort(
        (a, b) =>
          toTimestamp(b.updatedAt) - toTimestamp(a.updatedAt) ||
          compareStrings(String(a.title || ''), String(b.title || '')),
      )
      .slice(0, limit);
  }

  const tokenizedQuery = tokenize(rawQuery);
  const queryTerms = Array.from(
    new Set(tokenizedQuery.length > 0 ? tokenizedQuery : rawQuery.split(/\s+/).filter(Boolean)),
  );

  const scored = [];

  for (const item of filtered) {
    const titleLower = normalizeText(item.title || '');
    const titleTokens = new Set(tokenize(item.title || ''));
    const labelList = normalizeLabels(item.labels).map((label) => normalizeText(label));
    const labelTokens = new Set(tokenize(labelList.join(' ')));
    const excerptLower = normalizeText(item.excerpt || '');
    const excerptTokens = new Set(tokenize(item.excerpt || ''));
    const storedTokens = new Set(
      Array.isArray(item.tokens) ? item.tokens.map((t) => String(t || '').toLowerCase()) : [],
    );

    let matchScore = 0;

    if (rawQuery.length >= 2 && titleLower.includes(rawQuery)) {
      matchScore += titleLower === rawQuery ? 70 : 50;
    }
    if (rawQuery.length >= 2 && excerptLower.includes(rawQuery)) {
      matchScore += 10;
    }

    for (const term of queryTerms) {
      if (titleTokens.has(term) || matchesKeyword(titleLower, term)) {
        matchScore += 20;
      }
      if (
        labelTokens.has(term) ||
        labelList.some((label) => label === term || matchesKeyword(label, term))
      ) {
        matchScore += 15;
      }
      if (excerptTokens.has(term) || matchesKeyword(excerptLower, term)) {
        matchScore += 6;
      }
      if (storedTokens.has(term)) {
        matchScore += 4;
      }
    }

    if (matchScore > 0) {
      scored.push({ ...item, matchScore });
    }
  }

  scored.sort(
    (a, b) =>
      b.matchScore - a.matchScore ||
      toTimestamp(b.updatedAt) - toTimestamp(a.updatedAt) ||
      compareStrings(String(a.title || ''), String(b.title || '')),
  );

  return scored.slice(0, limit);
}
