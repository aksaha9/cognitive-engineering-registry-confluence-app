import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SHORT_TECH_TOKENS,
  STOP_WORDS,
  buildCategorySummary,
  classifyItem,
  clusterSubTopics,
  detectOverlaps,
  extractTopTokens,
  findRelatedItems,
  searchIndexItems,
  summarizeDuplicateRisk,
  tokenize,
} from '../src/services/classifier.js';
import { DEFAULT_CATEGORIES } from '../src/services/defaults.js';
import {
  decodeHtmlEntities,
  deriveJiraBrowseUrl,
  extractSiteOrigin,
  stripConfluenceHtml,
} from '../src/services/textUtils.js';

test('tokenize preserves tech tokens, handles ci/cd & hyphens, and strips stop words', () => {
  const input =
    'How to Setup CI/CD Pipeline for AWS S3, EC2, Kubernetes (k8s) & OAuth/JWT using On-Call Docs!';
  const tokens = tokenize(input);

  assert.ok(tokens.includes('ci/cd'));
  assert.ok(tokens.includes('pipeline'));
  assert.ok(tokens.includes('aws'));
  assert.ok(tokens.includes('s3'));
  assert.ok(tokens.includes('ec2'));
  assert.ok(tokens.includes('kubernetes'));
  assert.ok(tokens.includes('k8s'));
  assert.ok(tokens.includes('oauth'));
  assert.ok(tokens.includes('jwt'));
  assert.ok(tokens.includes('on-call'));

  // Stop words & noise words removed
  assert.equal(tokens.includes('how'), false);
  assert.equal(tokens.includes('to'), false);
  assert.equal(tokens.includes('using'), false);
  assert.equal(tokens.includes('docs'), false);
  assert.equal(tokens.includes('setup'), false);
  assert.ok(STOP_WORDS.has('confluence'));
  assert.ok(STOP_WORDS.has('jira'));

  // Empty / non-string inputs return empty arrays cleanly
  assert.deepEqual(tokenize(''), []);
  assert.deepEqual(tokenize(null), []);
});

test('extractTopTokens sorts by frequency descending and tie-breaks alphabetically', () => {
  const text = 'kubernetes helm docker kubernetes terraform docker api';
  const top = extractTopTokens(text, 4);

  // docker (2), kubernetes (2) -> alphabetical tie-break: docker before kubernetes
  // then api (1), helm (1) -> alphabetical tie-break before terraform (1)
  assert.deepEqual(top, ['docker', 'kubernetes', 'api', 'helm']);
  assert.deepEqual(extractTopTokens(text, 0), []);
});

test('classifyItem accurately classifies all 8 default categories', () => {
  const samples = [
    {
      expected: 'DevOps',
      item: {
        title: 'GitHub Actions CI/CD Deployment Pipeline',
        labels: ['kubernetes', 'helm'],
        spaceOrProject: 'PLATFORM',
        excerpt: 'Automated argocd build and release pipeline.',
      },
    },
    {
      expected: 'DevSecOps',
      item: {
        title: 'SAST and DAST Compliance Pipeline with Trivy',
        labels: ['sbom', 'opa'],
        spaceOrProject: 'SECOPS',
        excerpt: 'Container security and secrets scanning before release.',
      },
    },
    {
      expected: 'Security Engineering',
      item: {
        title: 'OAuth and JWT Authentication Architecture',
        labels: ['rbac', 'sso'],
        spaceOrProject: 'SECURITY',
        excerpt: 'Enforcing MFA, SAML, and zero trust threat model.',
      },
    },
    {
      expected: 'Cloud Ops',
      item: {
        title: 'AWS S3 & EC2 On-Call Runbook',
        labels: ['observability', 'slo'],
        spaceOrProject: 'INFRA',
        excerpt: 'CloudWatch alerting and SRE incident response guide.',
      },
    },
    {
      expected: 'Engineering',
      item: {
        title: 'RFC: Payments Microservice API Design Doc',
        labels: ['adr', 'graphql'],
        spaceOrProject: 'ENG',
        excerpt: 'Backend database schema migration and SDK performance.',
      },
    },
    {
      expected: 'Mobile',
      item: {
        title: 'iOS Swift and Android Kotlin Push Notification SDK',
        labels: ['react native', 'flutter'],
        spaceOrProject: 'MOBILE',
        excerpt: 'Xcode and Gradle builds for App Store and Play Store.',
      },
    },
    {
      expected: 'Web',
      item: {
        title: 'React TypeScript SPA Accessibility & Web Vitals',
        labels: ['ui kit', 'vite'],
        spaceOrProject: 'WEB',
        excerpt: 'Frontend CSS, HTML, DOM, and Next.js optimization.',
      },
    },
    {
      expected: 'System Engineering',
      item: {
        title: 'Linux Kernel Networking & Low Latency gRPC Storage Engine',
        labels: ['tcp', 'concurrency'],
        spaceOrProject: 'SYS',
        excerpt: 'Distributed systems memory management and binary protocol.',
      },
    },
  ];

  for (const { expected, item } of samples) {
    const result = classifyItem(item, DEFAULT_CATEGORIES);
    assert.equal(result.category, expected, `Expected ${item.title} -> ${expected}`);
    assert.ok(result.score > 0);
    assert.ok(result.matchedKeywords.length > 0);
  }
});

test('classifyItem respects title > labels > spaceOrProject > body weights, custom rules, and Uncategorized fallback', () => {
  // Title weight (4.0) beats single body keyword (1.0)
  const weighted = classifyItem({
    title: 'OAuth Token Service',
    labels: [],
    spaceOrProject: 'CORE',
    fullText: 'Mentioning kubernetes once in the body.',
  });
  assert.equal(weighted.category, 'Security Engineering');
  assert.equal(weighted.score, 4);
  assert.deepEqual(weighted.matchedKeywords, ['oauth']);

  // Labels (3.0) + spaceOrProject (2.5) = 5.5 > Title (4.0)
  const labelPlusSpace = classifyItem({
    title: 'OAuth Token Service',
    labels: ['terraform'],
    spaceOrProject: 'Pipeline Team',
    fullText: '',
  });
  assert.equal(labelPlusSpace.category, 'DevOps');
  assert.equal(labelPlusSpace.score, 5.5);

  // Word-boundary safety: 'api' must NOT match 'fastapi'
  const boundarySafe = classifyItem({
    title: 'FastAPI Notes',
    excerpt: 'Internal notes without matching keywords.',
  });
  assert.equal(boundarySafe.category, 'Uncategorized');
  assert.equal(boundarySafe.score, 0);
  assert.deepEqual(boundarySafe.matchedKeywords, []);

  // Custom rules support
  const customCategories = [
    { id: 'ml', name: 'ML Platform', keywords: ['feature store', 'pytorch'] },
  ];
  const customResult = classifyItem(
    { title: 'PyTorch Feature Store Training', excerpt: 'Model training.' },
    customCategories,
  );
  assert.equal(customResult.category, 'ML Platform');
  assert.equal(customResult.score, 8);
  assert.deepEqual(customResult.matchedKeywords, ['feature store', 'pytorch']);
});

test('clusterSubTopics groups shared terms in Title Case, preserves acronyms, leaves singletons General, and is pure', () => {
  const input = [
    {
      id: 'c1',
      type: 'confluence',
      title: 'Kubernetes CI/CD Pipeline Setup',
      labels: ['k8s', 'ci/cd'],
      category: 'DevOps',
      tokens: ['kubernetes', 'ci/cd', 'pipeline'],
    },
    {
      id: 'j1',
      type: 'jira',
      title: 'Fix Kubernetes CI/CD Pipeline Flakiness',
      labels: ['ci/cd'],
      category: 'DevOps',
      tokens: ['kubernetes', 'ci/cd', 'pipeline'],
    },
    {
      id: 'c2',
      type: 'confluence',
      title: 'Terraform State Locking Strategy',
      labels: ['terraform'],
      category: 'DevOps',
      tokens: ['terraform', 'state', 'locking'],
    },
    {
      id: 'c3',
      type: 'confluence',
      title: 'OAuth Token Rotation',
      labels: ['oauth', 'jwt'],
      category: 'Security Engineering',
      tokens: ['oauth', 'token', 'rotation', 'jwt'],
    },
    {
      id: 'j2',
      type: 'jira',
      title: 'OAuth Security Audit',
      labels: ['oauth', 'iam'],
      category: 'Security Engineering',
      tokens: ['oauth', 'security', 'iam'],
    },
    {
      id: 'c4',
      type: 'confluence',
      title: 'iOS Push Notification Guide',
      labels: ['ios'],
      category: 'Mobile',
      tokens: ['ios', 'push', 'notification'],
    },
  ];

  const snapshot = JSON.stringify(input);
  const clustered = clusterSubTopics(input);

  // Pure: input objects must not be mutated
  assert.equal(JSON.stringify(input), snapshot);
  assert.notEqual(clustered[0], input[0]);

  // c1 and j1 share the bigram "ci/cd pipeline" / "kubernetes ci/cd"
  assert.equal(clustered[0].subTopic, clustered[1].subTopic);
  assert.match(clustered[0].subTopic, /CI\/CD/);

  // c2 has no shared meaningful term in DevOps -> General
  assert.equal(clustered[2].subTopic, 'General');

  // c3 and j2 share OAuth
  assert.equal(clustered[3].subTopic, 'OAuth');
  assert.equal(clustered[4].subTopic, 'OAuth');

  // Singleton category Mobile -> General
  assert.equal(clustered[5].subTopic, 'General');
});

test('buildCategorySummary computes accurate cross-product totals and sorted subTopics', () => {
  const items = [
    { id: '1', type: 'confluence', category: 'DevOps', subTopic: 'CI/CD Pipeline' },
    { id: '2', type: 'jira', category: 'DevOps', subTopic: 'CI/CD Pipeline' },
    { id: '3', type: 'confluence', category: 'DevOps', subTopic: 'General' },
    { id: '4', type: 'confluence', category: 'Security Engineering', subTopic: 'OAuth' },
    { id: '5', type: 'jira', category: 'Web', subTopic: 'General' },
  ];

  const summary = buildCategorySummary(items);
  assert.equal(summary.length, 3);

  assert.deepEqual(summary[0], {
    name: 'DevOps',
    count: 3,
    confluenceCount: 2,
    jiraCount: 1,
    subTopics: [
      { name: 'CI/CD Pipeline', count: 2 },
      { name: 'General', count: 1 },
    ],
  });

  // Tie-break alphabetically between Security Engineering (1) and Web (1)
  assert.equal(summary[1].name, 'Security Engineering');
  assert.equal(summary[1].confluenceCount, 1);
  assert.equal(summary[1].jiraCount, 0);
  assert.equal(summary[2].name, 'Web');
  assert.equal(summary[2].confluenceCount, 0);
  assert.equal(summary[2].jiraCount, 1);
});

test('findRelatedItems & summarizeDuplicateRisk rank cross-product matches and enforce strict thresholds', () => {
  const index = {
    version: 2,
    items: [
      {
        id: 'confluence:101',
        sourceId: '101',
        type: 'confluence',
        title: 'OAuth2 Token Rotation Architecture',
        url: 'https://example.atlassian.net/wiki/101',
        spaceOrProject: 'SEC',
        category: 'Security Engineering',
        subTopic: 'OAuth',
        excerpt: 'How services rotate OAuth2 refresh tokens and validate JWT claims.',
        labels: ['oauth', 'jwt'],
        tokens: ['oauth2', 'token', 'rotation', 'jwt', 'claims'],
      },
      {
        id: 'jira:ENG-42',
        sourceId: 'ENG-42',
        type: 'jira',
        title: 'Implement OAuth2 Token Rotation Service',
        url: 'https://example.atlassian.net/browse/ENG-42',
        spaceOrProject: 'ENG',
        category: 'Security Engineering',
        subTopic: 'OAuth',
        excerpt: 'Track backend OAuth2 token rotation endpoints and JWT validation.',
        labels: ['oauth', 'jwt'],
        tokens: ['oauth2', 'token', 'rotation', 'jwt', 'validation'],
      },
      {
        id: 'confluence:202',
        sourceId: '202',
        type: 'confluence',
        title: 'OAuth Gateway Rate Limiting',
        url: 'https://example.atlassian.net/wiki/202',
        spaceOrProject: 'SEC',
        category: 'Security Engineering',
        subTopic: 'OAuth',
        excerpt: 'Configuring API gateway rate limits for public endpoints.',
        labels: ['oauth', 'gateway'],
        tokens: ['oauth', 'gateway', 'rate', 'limits'],
      },
      {
        id: 'confluence:303',
        sourceId: '303',
        type: 'confluence',
        title: 'iOS Xcode Build Signing Guide',
        url: 'https://example.atlassian.net/wiki/303',
        spaceOrProject: 'MOB',
        category: 'Mobile',
        subTopic: 'General',
        excerpt: 'Managing Apple provisioning profiles and Xcode certificates.',
        labels: ['ios', 'xcode'],
        tokens: ['ios', 'xcode', 'provisioning', 'certificates'],
      },
    ],
  };

  // High similarity -> Edit Existing (>= 60)
  const highMatches = findRelatedItems(
    {
      title: 'OAuth2 Token Rotation Architecture',
      text: 'Rotating OAuth2 refresh tokens and validating JWT claims across services.',
      labels: ['oauth', 'jwt'],
    },
    index,
  );
  assert.ok(highMatches.length >= 2);
  assert.equal(highMatches[0].id, 'confluence:101');
  assert.ok(highMatches[0].score >= 60);
  assert.equal(highMatches[0].riskLevel, 'High');
  assert.equal(highMatches[0].recommendation, 'Edit Existing');
  assert.ok(highMatches.some((m) => m.type === 'jira' && m.id === 'jira:ENG-42'));

  const highRisk = summarizeDuplicateRisk(highMatches);
  assert.equal(highRisk.riskLevel, 'High');
  assert.equal(highRisk.recommendation, 'Edit Existing');
  assert.equal(highRisk.topScore, highMatches[0].score);

  // excludeId filters out the current page itself
  const excludedMatches = findRelatedItems(
    {
      title: 'OAuth2 Token Rotation Architecture',
      text: 'Rotating OAuth2 refresh tokens and validating JWT claims across services.',
      labels: ['oauth', 'jwt'],
    },
    index,
    { excludeId: 'confluence:101' },
  );
  assert.equal(excludedMatches.some((m) => m.id === 'confluence:101'), false);

  // Medium similarity -> Create Complementary (30..59)
  const mediumMatches = findRelatedItems(
    {
      title: 'OAuth Gateway Caching Policy',
      text: 'Caching rules for OAuth gateway proxy responses.',
      labels: ['oauth'],
    },
    index,
    { minScore: 10 },
  );
  const mediumTop = mediumMatches[0];
  assert.equal(mediumTop.id, 'confluence:202');
  assert.ok(mediumTop.score >= 30 && mediumTop.score < 60, `Got score ${mediumTop.score}`);
  assert.equal(mediumTop.riskLevel, 'Medium');
  assert.equal(mediumTop.recommendation, 'Create Complementary');

  // Low similarity / no matches -> Safe to Create (< 30)
  const lowMatches = findRelatedItems('Kubernetes Terraform Helm Chart Upgrades', index);
  assert.equal(lowMatches.length, 0);
  assert.deepEqual(summarizeDuplicateRisk(lowMatches), {
    riskLevel: 'Low',
    recommendation: 'Safe to Create',
    topScore: 0,
  });
});

test('detectOverlaps finds unique pairs above threshold, sorts descending, and respects maxPairs', () => {
  const items = [
    {
      id: 'confluence:1',
      type: 'confluence',
      title: 'Kubernetes CI/CD Deployment Pipeline',
      url: 'https://example.test/1',
      spaceOrProject: 'ENG',
      category: 'DevOps',
      excerpt: 'Deploying microservices with Helm and ArgoCD on Kubernetes.',
      labels: ['kubernetes', 'ci/cd'],
    },
    {
      id: 'jira:2',
      type: 'jira',
      title: 'Kubernetes CI/CD Deployment Pipeline Automation',
      url: 'https://example.test/2',
      spaceOrProject: 'OPS',
      category: 'DevOps',
      excerpt: 'Automating microservice deployments with Helm and ArgoCD on Kubernetes.',
      labels: ['kubernetes', 'ci/cd'],
    },
    {
      id: 'confluence:3',
      type: 'confluence',
      title: 'OAuth2 SSO Authentication Flow',
      url: 'https://example.test/3',
      spaceOrProject: 'SEC',
      category: 'Security Engineering',
      excerpt: 'Single sign-on with OAuth2 and MFA enforcement.',
      labels: ['oauth2', 'sso'],
    },
    {
      id: 'jira:4',
      type: 'jira',
      title: 'OAuth2 SSO Authentication Integration',
      url: 'https://example.test/4',
      spaceOrProject: 'SEC',
      category: 'Security Engineering',
      excerpt: 'Integrating OAuth2 single sign-on with MFA checks.',
      labels: ['oauth2', 'sso'],
    },
  ];

  const allOverlaps = detectOverlaps(items, { threshold: 35, maxPairs: 10 });
  assert.equal(allOverlaps.length, 2);
  assert.ok(allOverlaps[0].score >= allOverlaps[1].score);
  assert.notEqual(allOverlaps[0].itemA.id, allOverlaps[0].itemB.id);
  assert.ok(allOverlaps[0].sharedTerms.length > 0);

  // Respects maxPairs cap
  const capped = detectOverlaps(items, { threshold: 35, maxPairs: 1 });
  assert.equal(capped.length, 1);
});

test('searchIndexItems ranks keyword matches and handles category/type filters and blank queries', () => {
  const index = [
    {
      id: 'c1',
      type: 'confluence',
      title: 'Kubernetes Deployment Guide',
      category: 'DevOps',
      excerpt: 'How to deploy workloads with Helm.',
      labels: ['kubernetes'],
      tokens: ['kubernetes', 'deploy', 'helm'],
      updatedAt: '2026-01-10T10:00:00Z',
    },
    {
      id: 'j1',
      type: 'jira',
      title: 'Migrate Auth Service to Kubernetes',
      category: 'DevOps',
      excerpt: 'Move legacy auth container to k8s cluster.',
      labels: ['k8s'],
      tokens: ['auth', 'kubernetes', 'k8s'],
      updatedAt: '2026-01-15T10:00:00Z',
    },
    {
      id: 'c2',
      type: 'confluence',
      title: 'OAuth Security Policy',
      category: 'Security Engineering',
      excerpt: 'Token rotation policy for kubernetes workloads.',
      labels: ['oauth'],
      tokens: ['oauth', 'token', 'kubernetes'],
      updatedAt: '2026-01-20T10:00:00Z',
    },
  ];

  // Keyword ranking: title match ranks above excerpt-only match
  const results = searchIndexItems('kubernetes', index);
  assert.equal(results.length, 3);
  assert.ok(results[0].matchScore >= results[1].matchScore);
  assert.ok(results[1].matchScore > results[2].matchScore);
  assert.equal(results[2].id, 'c2');

  // Filter by category (case-insensitive) and type
  const filteredJira = searchIndexItems('kubernetes', index, {
    category: 'devops',
    type: 'jira',
  });
  assert.equal(filteredJira.length, 1);
  assert.equal(filteredJira[0].id, 'j1');

  // Blank query returns filtered items sorted by updatedAt desc with matchScore: 0
  const blankAll = searchIndexItems('   ', index, { category: 'all', type: 'all' });
  assert.deepEqual(
    blankAll.map((item) => item.id),
    ['c2', 'j1', 'c1'],
  );
  assert.ok(blankAll.every((item) => item.matchScore === 0));
});

test('stripConfluenceHtml, tokenize, and clusterSubTopics clean HTML entities, filler words, and 2-char noise while preserving tech tokens', () => {
  const html = `
    <p>General&nbsp;Details&mdash;Describe&hellip; &ldquo;System&rsquo;s&rdquo; &lsquo;S3&rsquo; &amp; UI design</p>
    <p>Untitled&#8217;s &#x2019;s double-encoded &amp;rsquo;s xy ab 01&ndash;02 &rdquo;</p>
  `;

  const plain = stripConfluenceHtml(html);
  assert.equal(plain.includes('rsquo'), false);
  assert.equal(plain.includes('lsquo'), false);
  assert.equal(plain.includes('ldquo'), false);
  assert.equal(plain.includes('rdquo'), false);
  assert.equal(plain.includes('mdash'), false);
  assert.equal(plain.includes('ndash'), false);
  assert.equal(plain.includes('hellip'), false);
  assert.equal(plain.includes('nbsp'), false);
  assert.equal(decodeHtmlEntities('&amp;rsquo; &#8217; &#x2019;'), "' ' '");

  const tokens = tokenize(plain);
  // Zero entity remnants
  for (const remnant of ['rsquo', 'lsquo', 'ldquo', 'rdquo', 'nbsp', 'mdash', 'ndash', 'hellip', 'amp']) {
    assert.equal(tokens.includes(remnant), false, `Unexpected entity token: ${remnant}`);
  }
  // Filler words stripped
  for (const filler of ['details', 'general', 'describe', 'untitled']) {
    assert.equal(tokens.includes(filler), false, `Unexpected filler token: ${filler}`);
  }
  // 2-char noise stripped, SHORT_TECH_TOKENS retained
  assert.equal(tokens.includes('xy'), false);
  assert.equal(tokens.includes('ab'), false);
  assert.equal(tokens.includes('01'), false);
  assert.equal(tokens.includes('02'), false);
  assert.ok(SHORT_TECH_TOKENS.has('s3'));
  assert.ok(SHORT_TECH_TOKENS.has('ui'));
  assert.ok(tokens.includes('s3'));
  assert.ok(tokens.includes('ui'));
  assert.ok(tokens.includes('system'));
  assert.ok(tokens.includes('design'));

  // clusterSubTopics never surfaces entity remnants or filler words as subTopics
  const clustered = clusterSubTopics([
    {
      id: 'c10',
      type: 'confluence',
      title: 'Untitled General Details &rsquo;s S3 Bucket Policy',
      category: 'Cloud Ops',
      excerpt: plain,
    },
    {
      id: 'c11',
      type: 'confluence',
      title: 'General Details &amp;rsquo;s S3 Encryption Policy',
      category: 'Cloud Ops',
      excerpt: plain,
    },
  ]);

  assert.equal(clustered[0].subTopic.toLowerCase().includes('rsquo'), false);
  assert.equal(clustered[0].subTopic.toLowerCase().includes('general'), false);
  assert.equal(clustered[0].subTopic.toLowerCase().includes('details'), false);
  assert.ok(['S3', 'Policy'].includes(clustered[0].subTopic));
});

test('classifyItem classifies Mobile requirements doc in space MD as Mobile rather than DevOps', () => {
  const result = classifyItem({
    title: 'Mobile app version 2.0 - Requirements List',
    spaceOrProject: 'MD',
    spaceName: 'Mobile Development',
    fullText: 'Release notes for upcoming deployment window and build schedule.',
    labels: [],
  });

  assert.equal(result.category, 'Mobile');
  assert.ok(result.score >= 8, `Expected high Mobile confidence score, got ${result.score}`);
});

test('classifyItem applies 2.5x weight for combined spaceOrProject and spaceName', () => {
  const result = classifyItem({
    title: 'Quarterly Roadmap',
    labels: [],
    spaceOrProject: 'MOBL',
    spaceName: 'Mobile Development',
    fullText: '',
  });

  assert.equal(result.category, 'Mobile');
  // 'mobl' (2.5) + 'mobile' (2.5) = 5.0
  assert.equal(result.score, 5);
  assert.deepEqual(result.matchedKeywords, ['mobile', 'mobl']);
});

test('buildCategorySummary preserves 0-match configured categories and orders Uncategorized last only when non-empty', () => {
  const configuredCategories = [
    { id: 'devops', name: 'DevOps', keywords: ['kubernetes'] },
    { id: 'devsecops', name: 'DevSecOps', keywords: ['sbom'] },
    { id: 'ai-security', name: 'AI Security', keywords: ['prompt injection'] },
  ];

  const items = [
    { id: '1', type: 'confluence', category: 'DevOps', subTopic: 'Kubernetes' },
    { id: '2', type: 'jira', category: 'Uncategorized', subTopic: 'General' },
  ];

  const summary = buildCategorySummary(items, configuredCategories);
  assert.deepEqual(
    summary.map((entry) => entry.name),
    ['DevOps', 'AI Security', 'DevSecOps', 'Uncategorized'],
  );

  // Zero-match configured categories must remain present with count 0.
  assert.deepEqual(summary[1], {
    name: 'AI Security',
    count: 0,
    confluenceCount: 0,
    jiraCount: 0,
    subTopics: [],
  });
  assert.deepEqual(summary[2], {
    name: 'DevSecOps',
    count: 0,
    confluenceCount: 0,
    jiraCount: 0,
    subTopics: [],
  });
  assert.equal(summary[3].name, 'Uncategorized');
  assert.equal(summary[3].count, 1);

  // When no items are Uncategorized, Uncategorized is omitted completely.
  const withoutUncategorized = buildCategorySummary(
    [{ id: '1', type: 'confluence', category: 'DevOps', subTopic: 'Kubernetes' }],
    configuredCategories,
  );
  assert.deepEqual(
    withoutUncategorized.map((entry) => entry.name),
    ['DevOps', 'AI Security', 'DevSecOps'],
  );
});

test('extractSiteOrigin and deriveJiraBrowseUrl strip /wiki and never use api.atlassian.com', () => {
  assert.equal(
    extractSiteOrigin('https://one-atlas-waqb.atlassian.net/wiki'),
    'https://one-atlas-waqb.atlassian.net',
  );
  assert.equal(
    extractSiteOrigin('https://one-atlas-waqb.atlassian.net/wiki/'),
    'https://one-atlas-waqb.atlassian.net',
  );
  assert.equal(
    extractSiteOrigin('https://api.atlassian.com/ex/jira/abc-123/rest/api/3/issue/10001'),
    '',
  );

  const issue = {
    key: 'ENG-42',
    self: 'https://api.atlassian.com/ex/jira/abc-123/rest/api/3/issue/10001',
  };

  // Uses real tenant origin from Confluence _links.base / siteUrl, never issue.self.
  assert.equal(
    deriveJiraBrowseUrl(issue, 'https://one-atlas-waqb.atlassian.net/wiki'),
    'https://one-atlas-waqb.atlassian.net/browse/ENG-42',
  );

  // Rejects api.atlassian.com and falls back to relative /browse/{key}.
  assert.equal(deriveJiraBrowseUrl(issue, issue.self), '/browse/ENG-42');
  assert.equal(deriveJiraBrowseUrl(issue, ''), '/browse/ENG-42');
});
