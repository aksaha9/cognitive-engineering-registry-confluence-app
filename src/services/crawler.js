import api, { route } from '@forge/api';
import {
  MAX_CONFLUENCE_PAGES,
  MAX_EXCERPT_LENGTH,
  MAX_JIRA_ISSUES,
} from './defaults.js';

/**
 * Decodes common HTML entities found in Confluence storage XHTML markup.
 */
function decodeHtmlEntities(text) {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const parsed = Number.parseInt(code, 10);
      return Number.isFinite(parsed) ? String.fromCharCode(parsed) : ' ';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const parsed = Number.parseInt(hex, 16);
      return Number.isFinite(parsed) ? String.fromCharCode(parsed) : ' ';
    });
}

/**
 * Strips Confluence storage format HTML/XML (including `<ac:*>` macros and
 * `<script>`/`<style>` blocks) cleanly down to readable plain text.
 */
export function stripConfluenceHtml(html) {
  if (typeof html !== 'string' || !html) {
    return '';
  }

  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<ac:parameter[^>]*>[\s\S]*?<\/ac:parameter>/gi, ' ');

  // Replace tags with a space so adjacent block elements don't glue words together.
  const withoutTags = withoutScripts.replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(withoutTags).replace(/\s+/g, ' ').trim();
}

/**
 * Safely flattens a Jira Atlassian Document Format (ADF) JSON tree into plain text.
 * Handles plain strings, null/undefined, nested content arrays, hard breaks, and mentions.
 */
export function extractAdfText(doc) {
  if (!doc) {
    return '';
  }

  if (typeof doc === 'string') {
    return doc.replace(/\s+/g, ' ').trim();
  }

  const parts = [];

  function walk(node) {
    if (!node || typeof node !== 'object') {
      return;
    }

    if (typeof node.text === 'string') {
      parts.push(node.text);
    }

    if (node.type === 'hardBreak') {
      parts.push(' ');
    }

    if (node.type === 'mention' && typeof node.attrs?.text === 'string') {
      parts.push(node.attrs.text);
    }

    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        walk(child);
      }
      // Add subtle boundary spacing after block-level nodes.
      if (
        node.type === 'paragraph' ||
        node.type === 'heading' ||
        node.type === 'listItem' ||
        node.type === 'codeBlock' ||
        node.type === 'blockquote'
      ) {
        parts.push(' ');
      }
    }
  }

  walk(doc);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Extracts the opaque `cursor` query parameter from a Confluence v2 `_links.next`
 * relative URL so we never interpolate raw path strings into Forge's `route` tag.
 */
export function extractCursorFromNextLink(nextLink) {
  if (typeof nextLink !== 'string' || !nextLink) {
    return null;
  }

  try {
    const parsed = new URL(nextLink, 'https://placeholder.invalid');
    return parsed.searchParams.get('cursor') || null;
  } catch {
    return null;
  }
}

/**
 * Builds a clean excerpt capped at `MAX_EXCERPT_LENGTH` (240 chars).
 */
function buildExcerpt(plainText) {
  if (!plainText) {
    return '';
  }

  if (plainText.length <= MAX_EXCERPT_LENGTH) {
    return plainText;
  }

  return `${plainText.slice(0, MAX_EXCERPT_LENGTH - 3).trimEnd()}...`;
}

/**
 * Builds a user-clickable Confluence page URL from `_links.base` and `_links.webui`.
 */
function buildConfluenceUrl(page, siteBaseUrl) {
  const webui = page?._links?.webui || '';
  if (!webui) {
    return '';
  }

  if (/^https?:\/\//i.test(webui)) {
    return webui;
  }

  return siteBaseUrl ? `${siteBaseUrl.replace(/\/$/, '')}${webui}` : webui;
}

/**
 * Derives the Jira issue browse URL from `issue.self`.
 */
export function deriveJiraBrowseUrl(issue) {
  const key = issue?.key || '';
  if (!key) {
    return '';
  }

  if (typeof issue?.self === 'string' && issue.self) {
    try {
      const origin = new URL(issue.self).origin;
      return `${origin}/browse/${key}`;
    } catch {
      // Fall through to relative browse URL if `self` is malformed.
    }
  }

  return `/browse/${key}`;
}

/**
 * Formats a concise human-readable error message from a fetch response or thrown error.
 */
function describeError(errorOrStatus, contextLabel) {
  if (typeof errorOrStatus === 'number') {
    return `${contextLabel} returned HTTP ${errorOrStatus}.`;
  }

  const message =
    errorOrStatus instanceof Error
      ? errorOrStatus.message
      : String(errorOrStatus || 'Unknown error');
  return `${contextLabel} failed: ${message}`;
}

/**
 * Fetches all active Confluence spaces via v2 API so we can resolve readable
 * space keys from `spaceId` and honor optional `config.confluenceSpaces` filters.
 */
async function fetchConfluenceSpaces() {
  const spaceById = new Map();
  const spaceIdByKey = new Map();
  let cursor = null;

  do {
    const response = cursor
      ? await api.asApp().requestConfluence(
          route`/wiki/api/v2/spaces?status=current&limit=250&cursor=${cursor}`,
          { headers: { Accept: 'application/json' } }
        )
      : await api.asApp().requestConfluence(
          route`/wiki/api/v2/spaces?status=current&limit=250`,
          { headers: { Accept: 'application/json' } }
        );

    if (!response.ok) {
      throw new Error(describeError(response.status, 'Confluence spaces API'));
    }

    const data = await response.json();
    const results = Array.isArray(data?.results) ? data.results : [];

    for (const space of results) {
      if (!space?.id) {
        continue;
      }

      const id = String(space.id);
      const key = String(space.key || id);
      const name = String(space.name || key);
      spaceById.set(id, { id, key, name });
      spaceIdByKey.set(key.toUpperCase(), id);
    }

    cursor = extractCursorFromNextLink(data?._links?.next);
  } while (cursor);

  return { spaceById, spaceIdByKey };
}

/**
 * Crawls Confluence pages using REST API v2 with cursor pagination.
 * Caps results at `MAX_CONFLUENCE_PAGES` (150) to protect Forge timeout and KVS limits.
 */
export async function crawlConfluencePages(config) {
  const warnings = [];
  const items = [];

  try {
    const { spaceById, spaceIdByKey } = await fetchConfluenceSpaces();

    // Resolve optional configured space keys into Confluence v2 numeric space IDs.
    const requestedSpaces = Array.isArray(config?.confluenceSpaces)
      ? config.confluenceSpaces
      : [];
    const targetSpaceIds = [];

    if (requestedSpaces.length > 0) {
      for (const rawKey of requestedSpaces) {
        const key = String(rawKey || '').trim().toUpperCase();
        const foundId = spaceIdByKey.get(key);
        if (foundId) {
          targetSpaceIds.push(foundId);
        } else {
          warnings.push(`Configured Confluence space "${key}" was not found or is inaccessible.`);
        }
      }

      if (targetSpaceIds.length === 0) {
        warnings.push('No configured Confluence spaces matched; skipping Confluence page crawl.');
        return { items: [], warnings };
      }
    }

    // Confluence v2 accepts comma-separated numeric space IDs in the `space-id` query param.
    const spaceIdFilter = targetSpaceIds.length > 0 ? targetSpaceIds.join(',') : null;
    let cursor = null;
    let reachedCap = false;

    do {
      let response;
      if (spaceIdFilter && cursor) {
        response = await api.asApp().requestConfluence(
          route`/wiki/api/v2/pages?body-format=storage&status=current&limit=50&space-id=${spaceIdFilter}&cursor=${cursor}`,
          { headers: { Accept: 'application/json' } }
        );
      } else if (spaceIdFilter) {
        response = await api.asApp().requestConfluence(
          route`/wiki/api/v2/pages?body-format=storage&status=current&limit=50&space-id=${spaceIdFilter}`,
          { headers: { Accept: 'application/json' } }
        );
      } else if (cursor) {
        response = await api.asApp().requestConfluence(
          route`/wiki/api/v2/pages?body-format=storage&status=current&limit=50&cursor=${cursor}`,
          { headers: { Accept: 'application/json' } }
        );
      } else {
        response = await api.asApp().requestConfluence(
          route`/wiki/api/v2/pages?body-format=storage&status=current&limit=50`,
          { headers: { Accept: 'application/json' } }
        );
      }

      if (!response.ok) {
        warnings.push(describeError(response.status, 'Confluence pages API'));
        break;
      }

      const data = await response.json();
      const siteBaseUrl = data?._links?.base || '';
      const results = Array.isArray(data?.results) ? data.results : [];

      for (const page of results) {
        if (items.length >= MAX_CONFLUENCE_PAGES) {
          reachedCap = true;
          break;
        }

        const sourceId = String(page.id || '');
        if (!sourceId) {
          continue;
        }

        const storageHtml = page?.body?.storage?.value || '';
        const plainText = stripConfluenceHtml(storageHtml);
        const spaceInfo = spaceById.get(String(page.spaceId || ''));
        const spaceKey = spaceInfo?.key || String(page.spaceId || 'SPACE');

        items.push({
          id: `confluence:${sourceId}`,
          sourceId,
          type: 'confluence',
          title: String(page.title || 'Untitled page'),
          url: buildConfluenceUrl(page, siteBaseUrl),
          spaceOrProject: spaceKey,
          excerpt: buildExcerpt(plainText),
          fullText: plainText.slice(0, 4000),
          labels: [],
          updatedAt: page?.version?.createdAt || page?.createdAt || null,
        });
      }

      cursor = reachedCap ? null : extractCursorFromNextLink(data?._links?.next);
      if (items.length >= MAX_CONFLUENCE_PAGES && data?._links?.next) {
        reachedCap = true;
        break;
      }
    } while (cursor);

    if (reachedCap) {
      warnings.push(
        `Confluence crawl capped at ${MAX_CONFLUENCE_PAGES} pages for MVP performance and KVS limits.`
      );
    }
  } catch (error) {
    warnings.push(describeError(error, 'Confluence crawl'));
  }

  return { items, warnings };
}

/**
 * Builds a bounded JQL string as required by `POST /rest/api/3/search/jql`.
 * Sanitizes project keys to prevent malformed or injected JQL.
 */
function buildBoundedJql(jiraProjects) {
  const safeKeys = (Array.isArray(jiraProjects) ? jiraProjects : [])
    .map((key) => String(key || '').trim().toUpperCase())
    .filter((key) => /^[A-Z0-9_]+$/.test(key));

  if (safeKeys.length > 0) {
    const quoted = safeKeys.map((key) => `"${key}"`).join(', ');
    return `project in (${quoted}) ORDER BY updated DESC`;
  }

  // Jira's enhanced JQL endpoint rejects unbounded queries like `ORDER BY updated DESC`.
  return 'updated >= -3650d ORDER BY updated DESC';
}

/**
 * Crawls Jira issues using `POST /rest/api/3/search/jql` with token pagination.
 *
 * CRITICAL GRACEFUL DEGRADATION:
 * If Jira is not installed on the site, lacks app access, or returns 403/404,
 * this function never throws — it records a clear warning and returns `[]` so
 * Confluence indexing always completes cleanly.
 */
export async function crawlJiraIssues(config) {
  const warnings = [];
  const items = [];

  try {
    const jql = buildBoundedJql(config?.jiraProjects);
    let nextPageToken = null;
    let reachedCap = false;

    do {
      const body = {
        jql,
        maxResults: 50,
        // `fields` MUST be listed explicitly on /rest/api/3/search/jql or rows return only `id`.
        fields: ['summary', 'description', 'labels', 'project', 'updated'],
      };

      if (nextPageToken) {
        body.nextPageToken = nextPageToken;
      }

      const response = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const status = response.status;
        if (status === 403 || status === 404) {
          warnings.push(
            `Jira indexing skipped (HTTP ${status} — Jira may not be installed or accessible on this site).`
          );
        } else {
          warnings.push(describeError(status, 'Jira JQL search API'));
        }
        return { items, warnings };
      }

      const data = await response.json();
      const issues = Array.isArray(data?.issues) ? data.issues : [];

      for (const issue of issues) {
        if (items.length >= MAX_JIRA_ISSUES) {
          reachedCap = true;
          break;
        }

        const key = String(issue?.key || issue?.id || '');
        if (!key) {
          continue;
        }

        const fields = issue?.fields || {};
        const plainDescription = extractAdfText(fields.description);
        const labels = Array.isArray(fields.labels)
          ? fields.labels.filter((label) => typeof label === 'string')
          : [];

        items.push({
          id: `jira:${key}`,
          sourceId: key,
          type: 'jira',
          title: String(fields.summary || key),
          url: deriveJiraBrowseUrl(issue),
          spaceOrProject: String(fields.project?.key || 'JIRA'),
          excerpt: buildExcerpt(plainDescription),
          fullText: plainDescription.slice(0, 4000),
          labels,
          updatedAt: typeof fields.updated === 'string' ? fields.updated : null,
        });
      }

      // On the last page, `nextPageToken` is absent (not null) and `isLast` is true.
      if (data?.isLast || !data?.nextPageToken || reachedCap) {
        if (items.length >= MAX_JIRA_ISSUES && !data?.isLast && data?.nextPageToken) {
          reachedCap = true;
        }
        nextPageToken = null;
      } else {
        nextPageToken = data.nextPageToken;
      }
    } while (nextPageToken);

    if (reachedCap) {
      warnings.push(
        `Jira crawl capped at ${MAX_JIRA_ISSUES} issues for MVP performance and KVS limits.`
      );
    }
  } catch (error) {
    warnings.push(
      `Jira indexing skipped (${error instanceof Error ? error.message : 'unavailable on this site'}).`
    );
  }

  return { items, warnings };
}

/**
 * Fetches a single Confluence page (with body and labels) using `.asUser()` so
 * Atlassian enforces the viewing user's permissions inside the Content Byline.
 */
export async function fetchSingleConfluencePage(pageId) {
  if (!pageId) {
    return { page: null, warning: 'No Confluence page ID provided.' };
  }

  try {
    const response = await api.asUser().requestConfluence(
      route`/wiki/api/v2/pages/${String(pageId)}?body-format=storage&include-labels=true`,
      { headers: { Accept: 'application/json' } }
    );

    if (!response.ok) {
      return {
        page: null,
        warning: describeError(response.status, `Confluence page ${pageId} lookup`),
      };
    }

    const data = await response.json();
    const storageHtml = data?.body?.storage?.value || '';
    const plainText = stripConfluenceHtml(storageHtml);
    const labelResults = Array.isArray(data?.labels?.results) ? data.labels.results : [];
    const labels = labelResults
      .map((entry) => entry?.name)
      .filter((name) => typeof name === 'string' && name.trim().length > 0);

    return {
      page: {
        id: `confluence:${String(pageId)}`,
        sourceId: String(pageId),
        type: 'confluence',
        title: String(data?.title || 'Untitled page'),
        spaceId: data?.spaceId ? String(data.spaceId) : null,
        excerpt: buildExcerpt(plainText),
        fullText: plainText.slice(0, 4000),
        labels,
        updatedAt: data?.version?.createdAt || data?.createdAt || null,
      },
      warning: null,
    };
  } catch (error) {
    return {
      page: null,
      warning: describeError(error, `Confluence page ${pageId} lookup`),
    };
  }
}
