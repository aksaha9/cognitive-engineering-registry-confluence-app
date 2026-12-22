# Cognitive Engineering Registry

An Atlassian Forge Cloud app built for **Codegeist 2026** that turns sprawling Confluence pages and Jira issues into a searchable, categorized engineering knowledge map—and proactively warns teams before they duplicate existing work.

**100% Forge-native (Runs on Atlassian)** • **Zero external API keys** • **Zero external egress** • **No paid Forge LLM APIs**

---

## Overview

Growing engineering organizations accumulate RFCs, architecture decision records (ADRs), runbooks, API specs, and Jira initiatives across dozens of spaces and projects. When teams cannot quickly tell what already exists, they end up writing duplicate docs, re-solving solved problems, and leaving critical domains undocumented.

**Cognitive Engineering Registry** continuously crawls your Confluence pages and Jira issues directly inside Atlassian Forge, categorizes them with a deterministic keyword-weighted engine, clusters related work into readable sub-topics, detects overlapping pairs, and surfaces actionable recommendations right where engineers work:

- On a centralized **Confluence Global Page** dashboard
- Inside a **Confluence Content Byline** popup on any page
- Directly inside **Rovo Chat** through the custom **Cognitive Eng Registry** agent

---

## Key Features

- **Dynamic Category Tiles**
  Displays every configured engineering category (defaults: *DevOps*, *DevSecOps*, *Security Engineering*, *Cloud Ops*, *Engineering*, *Mobile*, *Web*, *System Engineering*) with exact item counts, Confluence vs. Jira breakdowns, and top sub-topics. Categories with zero matching items remain visible so teams can spot documentation gaps immediately, and `Uncategorized` appears at the end only when non-empty.
- **Sub-Topic Clustering**
  Automatically extracts shared domain bigrams and keywords within each category (filtering HTML entities, stop words, and filler terms while preserving technical acronyms such as `CI/CD`, `AWS`, `S3`, `OAuth`, `JWT`, `RBAC`, and `iOS`). Clicking **Explore Category** opens a sub-topic drill-down with clickable links to every page and ticket.
- **Cross-Product Search & Overlap Radar**
  Provides live search across both Confluence and Jira with source (`All` | `Confluence` | `Jira`) and category filters, grouped by `Category / Sub-Topic` with relevance scores. Beneath the search bar, the Overlap Radar highlights high- and medium-risk duplicate pairs computed using TF-IDF cosine similarity blended with weighted Jaccard overlap.
- **Content Byline Advisor (`Cognitive Registry Check`)**
  Inspects the active Confluence page via `.asUser()` permissions (with fallback to the stored index) and displays its detected category, sub-topic, duplicate risk level (`High`, `Medium`, `Low`), recommendation (`Edit Existing`, `Create Complementary`, or `Safe to Create`), and clickable links to related Confluence pages and Jira tickets with similarity percentages.
- **Rovo Discovery & Duplicate-Prevention Agent (`Cognitive Eng Registry`)**
  A Forge `rovo:agent` backed by an external prompt resource (`prompts/agent-prompt.md`) and three live `action` modules:
  - `search-registry` — Find existing docs, designs, and Jira issues by keyword or category.
  - `check-duplicates` — Evaluate proposed pages, RFCs, runbooks, or tickets for overlap before work starts.
  - `get-category-overview` — Return org-wide category coverage, overlap alerts, and `0`-item knowledge gaps.
- **Scheduled + On-Demand Sync**
  An hourly `scheduledTrigger` checks the configured crawl cadence (`hourly` | `daily` | `manual`) before running. Admins can also trigger **Scan & Sync Now** from the header or **Save & Re-Index** after updating categories, keywords, or space/project filters.

---

## Architecture

Everything runs natively on Atlassian's Forge platform (`nodejs24.x`, UI Kit `@forge/react` with Atlassian Design System tokens):

```text
Confluence (REST v2) ──┐
                       ├──► Crawler & Text Cleaner ──► Classifier & Similarity Engine ──► Forge KVS
Jira (REST v3 JQL)   ──┘   (src/services/crawler.js)   (src/services/classifier.js)       (@forge/kvs)
   [graceful fallback]                                                                    cer:config
                                                                                          cer:index
                                                                                              │
                            ┌─────────────────────────────────┬───────────────────────────────┤
                            ▼                                 ▼                               ▼
                  Global Page (UI Kit)              Content Byline (UI Kit)         Rovo Agent & Actions
                  src/frontend/index.jsx            src/frontend/byline.jsx         src/actions/registryActions.js
                  (3-Tab Interactive App)           (Live Page Overlap Check)       prompts/agent-prompt.md
```

### Technical Highlights

- **100% Forge-native & Runs on Atlassian:** Uses only Forge-hosted functions, `@forge/react` UI Kit, `@forge/kvs`, `@forge/api`, and Rovo (`rovo:agent` + `action`). Zero external API keys, zero `permissions.external` egress, and no Forge `llm` module usage.
- **Forge KVS Persistence (`src/services/storage.js`):** Stores `cer:config` (categories, keywords, space/project filters, crawl frequency) and `cer:index` (compact indexed items, category summaries, overlap pairs, warnings). Enforces compaction and multi-pass UTF-8 byte-size guards (`<= 220 KB`) to stay safely under Forge KVS's 240 KB value limit.
- **Cross-Product Crawler with Graceful Degradation (`src/services/crawler.js`):**
  - Confluence REST API v2: `GET /wiki/api/v2/spaces` and cursor-paginated `GET /wiki/api/v2/pages?body-format=storage&status=current&sort=-modified-date&limit=50` (capped at 150 most recently modified pages for MVP performance). Storage HTML/macros and HTML entities (`&rsquo;`, `&mdash;`, `&nbsp;`, numeric and double-encoded entities) are cleanly stripped to plain text.
  - Jira REST API v3: `POST /rest/api/3/search/jql` with bounded JQL ending in `ORDER BY updated DESC`, explicit `fields`, token pagination (`nextPageToken`), and safe ADF-to-text flattening (capped at 150 most recently updated issues). Wrapped in `try/catch` and HTTP status handling so **Confluence indexing still succeeds** with a clear warning if Jira is not installed or returns `403`/`404`.
- **Deterministic Classification & Similarity Engine (`src/services/classifier.js`):** Zero external dependencies. Weighted classification scores `title` (`4.0x`), `labels` (`3.0x`), `spaceOrProject` + `spaceName` (`2.5x`), and body text (`1.0x`). Duplicate detection blends corpus TF-IDF cosine similarity, weighted Jaccard similarity, and exact title-overlap boosts (`>= 60`: `High` / `Edit Existing`, `30–59`: `Medium` / `Create Complementary`, `< 30`: `Low` / `Safe to Create`).

### Least-Privilege Scopes

| Scope | Purpose |
| --- | --- |
| `read:page:confluence` | Crawl Confluence pages (`GET /wiki/api/v2/pages`) and inspect active page content in the byline (`GET /wiki/api/v2/pages/{id}`). |
| `read:space:confluence` | Resolve readable space keys/names and apply space filters (`GET /wiki/api/v2/spaces`). |
| `read:jira-work` | Search Jira issues using enhanced JQL (`POST /rest/api/3/search/jql`). |
| `storage:app` | Persist configuration and compact index data in Forge KVS (`@forge/kvs`). |

---

## Project Structure

```text
├── manifest.yml                       # Forge modules, resources, minimal scopes, nodejs24.x runtime
├── prompts/
│   └── agent-prompt.md                # External Rovo agent system prompt resource
├── src/
│   ├── index.js                       # Exports resolvers, Rovo actions, and scheduled trigger
│   ├── actions/registryActions.js     # Rovo actions: search-registry, check-duplicates, get-category-overview
│   ├── resolvers/index.js             # UI resolvers: getRegistryState, syncNow, saveConfig, searchRegistry, getPageAnalysis
│   ├── triggers/syncTrigger.js        # Hourly scheduled trigger honoring crawlFrequency
│   ├── services/
│   │   ├── defaults.js                # Default 8 categories, limits, and factory helpers
│   │   ├── textUtils.js               # Pure HTML entity decoder, ADF flattener, pagination helpers
│   │   ├── classifier.js              # Pure categorizer, sub-topic clusterer, TF-IDF similarity engine
│   │   ├── crawler.js                 # Confluence v2 & gracefully degraded Jira v3 crawler
│   │   ├── storage.js                 # @forge/kvs layer with 240 KB payload protection
│   │   └── syncService.js             # Sync orchestration & auto-initialization on empty index
│   └── frontend/
│       ├── index.jsx                  # Global Page UI Kit shell (header, KPIs, 3-tab navigation)
│       ├── byline.jsx                 # Content Byline popup UI Kit view
│       └── components/
│           ├── RegistryTab.jsx        # Category tiles grid & sub-topic drill-down
│           ├── SearchOverlapTab.jsx   # Cross-product search & overlap radar
│           └── ConfigTab.jsx          # Schedule, space/project filters, and category manager
└── tests/
    └── classifier.test.js             # Native Node.js unit tests (node:test)
```

---

## Setup & Local Development

### Prerequisites

- **Node.js 24** (see `.nvmrc`)
- **Atlassian Forge CLI** (`@forge/cli`), authenticated via `forge login`
- An Atlassian Cloud development site (Confluence required; Jira optional—and Rovo enabled to test the agent)

### Commands

```bash
# 1. Install dependencies
npm install

# 2. Run unit tests (Node's built-in test runner)
node --test

# 3. Run ESLint across src/
npm run lint

# 4. Validate manifest.yml and Forge app code
forge lint

# 5. Deploy to your development environment
forge deploy

# 6. Install onto your Atlassian site (select Confluence, and optionally Jira)
forge install
```

> **Tip:** Subsequent code-only updates require only `forge deploy`. Only re-run `forge install --upgrade` if `manifest.yml` scopes change.

---

## Judge Testing Instructions

1. **Open the Global Page & Run Initial Sync**
   In Confluence, navigate to **Apps → Cognitive Engineering Registry** and click **Scan & Sync Now**. Confirm the KPI cards update with exact counts for **Indexed Confluence Pages**, **Indexed Jira Issues** (or a clean warning banner if Jira is unavailable on the site), **Configured Categories**, and **Potential Overlaps**.
2. **Explore Dynamic Category Tiles & Sub-Topic Drill-Down**
   On the **Knowledge Registry** tab, verify all configured categories appear—including `0`-item categories highlighting knowledge gaps. Click **Explore Category** on any populated tile to inspect items grouped by auto-clustered sub-topics, with clickable links opening the source Confluence page or Jira ticket in a new tab.
3. **Test Cross-Product Search & Overlap Radar**
   Switch to the **Search & Overlap Radar** tab. Search for a keyword (e.g., `OAuth`, `pipeline`, or `mobile`), filter by **Source** or **Category**, and review the **Detected Overlaps & Potential Duplicates** list below showing risk lozenges, similarity percentages, shared terms, and links to both overlapping items.
4. **Customize Categories & Re-Index**
   Open the **Configuration** tab. Add a new category (for example, `AI Security` with keywords `prompt injection, llm, guardrails`), adjust crawl frequency or space/project filters if desired, and click **Save & Re-Index**. Confirm the success banner reports the updated configured category count and the new tile appears immediately on the **Knowledge Registry** tab.
5. **Check the Content Byline Advisor**
   Open any Confluence page and click **Cognitive Registry Check** in the content byline beneath the page title. Confirm it displays the page's detected **Category**, **Sub-Topic**, **Duplicate Risk**, **Recommendation**, and clickable related Confluence/Jira matches with similarity scores. Click **Re-check** to verify live refresh.
6. **Try the Rovo Agent (`Cognitive Eng Registry`)**
   Click **Ask Rovo Agent** in the Global Page header (or open Rovo Chat from the top navigation bar) and try these prompts:
   - *"Check if my proposed RFC 'OAuth2 Token Rotation Service' duplicates existing work."* → Invokes `check-duplicates` and returns a crisp Verdict, Markdown table, and 1-sentence next step.
   - *"Search the registry for Kubernetes deployment docs or tickets."* → Invokes `search-registry` with clickable links.
   - *"Show an org-wide overview of engineering knowledge categories and highlight gaps."* → Invokes `get-category-overview` and calls out `0`-item categories such as `DevSecOps` or `AI Security`.

---

## Support

For bug reports, feature requests, or questions about **Cognitive Engineering Registry**, please open an issue on [GitHub Issues](https://github.com/aksaha9/cognitive-engineering-registry-confluence-app/issues).

---

## Privacy

**Cognitive Engineering Registry** is designed with privacy and data residency first:

- **100% Runs on Atlassian:** The app runs entirely on Atlassian Forge Cloud infrastructure.
- **Minimal Metadata Only:** Stores only compact Confluence page and Jira issue metadata (titles, URLs, space/project keys, short plain-text excerpts, labels, categories, sub-topics, and domain tokens) along with admin configuration inside **Atlassian Forge Key-Value Store (KVS)**, isolated per app installation.
- **No Personal Data:** Does not collect, store, or process personal data (PII).
- **Zero External Transfers:** Sends **zero data to external servers** — the app declares no `permissions.external` egress rules and uses no external API keys or third-party LLM services.

---

## License

Licensed under the [MIT License](LICENSE). Copyright (c) 2026 Ashish Kumar Saha.
