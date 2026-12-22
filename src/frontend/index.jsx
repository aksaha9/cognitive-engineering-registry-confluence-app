import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  DynamicTable,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  xcss,
} from '@forge/react';
import { invoke, rovo } from '@forge/bridge';

/**
 * Minimal Phase 2 UI Kit shell for smoke-testing live backend crawling,
 * classification, sub-topic clustering, and Forge KVS persistence.
 * Full dashboard, search, overlap explorer, and settings polish arrive in Phase 3.
 */
const pageContainerStyles = xcss({
  paddingBlock: 'space.300',
  paddingInline: 'space.300',
});

const metricCardStyles = xcss({
  backgroundColor: 'elevation.surface',
  padding: 'space.200',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.small',
  minWidth: '160px',
  flexGrow: 1,
});

const tableSectionStyles = xcss({
  backgroundColor: 'elevation.surface',
  padding: 'space.200',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.small',
});

const CATEGORY_TABLE_HEAD = {
  cells: [
    { key: 'name', content: 'Category', isSortable: true },
    { key: 'subTopics', content: 'Top Sub-Topics' },
    { key: 'confluence', content: 'Confluence' },
    { key: 'jira', content: 'Jira' },
    { key: 'total', content: 'Total', isSortable: true },
  ],
};

function formatTimestamp(isoString) {
  if (!isoString) {
    return 'Never synced';
  }
  const date = new Date(isoString);
  return Number.isNaN(date.getTime()) ? isoString : date.toLocaleString();
}

const GlobalPageApp = () => {
  const [state, setState] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [rovoError, setRovoError] = useState(null);

  const loadState = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await invoke('getRegistryState');
      if (response?.error) {
        setErrorMessage(response.error);
      } else {
        setState(response);
      }
    } catch (error) {
      setErrorMessage(error?.message || 'Unable to load registry state.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleSyncNow = useCallback(async () => {
    setIsSyncing(true);
    setErrorMessage(null);

    try {
      const response = await invoke('syncNow');
      if (response?.error) {
        setErrorMessage(response.error);
      } else {
        setState(response);
      }
    } catch (error) {
      setErrorMessage(error?.message || 'Manual sync failed. Please try again.');
    } finally {
      setIsSyncing(false);
    }
  }, []);

  const handleOpenRovo = useCallback(async () => {
    setRovoError(null);

    try {
      const enabled = await rovo.isEnabled();
      if (!enabled) {
        setRovoError('Rovo is not enabled on this Atlassian site.');
        return;
      }

      await rovo.open({
        type: 'forge',
        agentName: 'Cognitive Eng Registry',
        agentKey: 'cer-discovery-agent',
        prompt: 'Show an overview of engineering knowledge categories',
      });
    } catch (error) {
      setRovoError(error?.message || 'Unable to open the Rovo agent right now.');
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const index = state?.index || null;
  const config = state?.config || null;
  const totals = index?.totals || {
    totalItems: 0,
    indexedPages: 0,
    indexedIssues: 0,
    categories: 0,
    duplicateAlerts: 0,
  };
  const warnings = Array.isArray(index?.warnings) ? index.warnings : [];

  const categoryRows = (index?.categorySummary || []).map((entry) => ({
    key: entry.name,
    cells: [
      { key: 'name', content: <Text weight="medium">{entry.name}</Text> },
      {
        key: 'subTopics',
        content: (
          <Text size="small" color="color.text.subtle">
            {(entry.subTopics || [])
              .slice(0, 3)
              .map((topic) => `${topic.name} (${topic.count})`)
              .join(', ') || 'General'}
          </Text>
        ),
      },
      { key: 'confluence', content: <Badge appearance="default">{entry.confluenceCount}</Badge> },
      { key: 'jira', content: <Badge appearance="default">{entry.jiraCount}</Badge> },
      { key: 'total', content: <Badge appearance="primary">{entry.count}</Badge> },
    ],
  }));

  return (
    <Box xcss={pageContainerStyles}>
      <Stack space="space.300">
        {/* Page Header */}
        <Inline spread="space-between" alignBlock="center" shouldWrap rowSpace="space.150">
          <Stack space="space.050">
            <Heading as="h1" size="large">
              Cognitive Engineering Registry
            </Heading>
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Text size="small" color="color.text.subtle">
                Last synced: {formatTimestamp(index?.lastSyncedAt)}
              </Text>
              <Lozenge appearance="inprogress">
                Schedule: {config?.crawlFrequency || 'hourly'}
              </Lozenge>
            </Inline>
          </Stack>
          <Inline space="space.100" alignBlock="center">
            <Button appearance="default" onClick={handleOpenRovo}>
              Ask Rovo Agent
            </Button>
            <Button
              appearance="primary"
              onClick={handleSyncNow}
              isDisabled={isSyncing || isLoading}
            >
              {isSyncing ? 'Syncing...' : 'Scan & Sync Now'}
            </Button>
          </Inline>
        </Inline>

        {errorMessage && (
          <SectionMessage appearance="error" title="Registry error">
            <Text>{errorMessage}</Text>
          </SectionMessage>
        )}

        {rovoError && (
          <SectionMessage appearance="warning" title="Rovo agent unavailable">
            <Text>{rovoError}</Text>
          </SectionMessage>
        )}

        {warnings.length > 0 && (
          <SectionMessage appearance="warning" title="Sync warnings">
            <Stack space="space.050">
              {warnings.map((warning, idx) => (
                <Text key={`warning-${idx}`}>{warning}</Text>
              ))}
            </Stack>
          </SectionMessage>
        )}

        {isLoading ? (
          <Box padding="space.200">
            <Inline space="space.100" alignBlock="center">
              <Spinner size="medium" />
              <Text color="color.text.subtle">Loading registry state...</Text>
            </Inline>
          </Box>
        ) : (
          <Stack space="space.300">
            {/* Live Summary KPIs */}
            <Inline space="space.200" shouldWrap rowSpace="space.200">
              <Box xcss={metricCardStyles}>
                <Stack space="space.075">
                  <Text size="small" color="color.text.subtle">
                    Indexed Confluence Pages
                  </Text>
                  <Badge appearance="primary">{totals.indexedPages}</Badge>
                </Stack>
              </Box>
              <Box xcss={metricCardStyles}>
                <Stack space="space.075">
                  <Text size="small" color="color.text.subtle">
                    Indexed Jira Issues
                  </Text>
                  <Badge appearance="primary">{totals.indexedIssues}</Badge>
                </Stack>
              </Box>
              <Box xcss={metricCardStyles}>
                <Stack space="space.075">
                  <Text size="small" color="color.text.subtle">
                    Active Categories
                  </Text>
                  <Badge appearance="default">{totals.categories}</Badge>
                </Stack>
              </Box>
              <Box xcss={metricCardStyles}>
                <Stack space="space.075">
                  <Text size="small" color="color.text.subtle">
                    Potential Overlaps
                  </Text>
                  <Badge appearance={totals.duplicateAlerts > 0 ? 'important' : 'default'}>
                    {totals.duplicateAlerts}
                  </Badge>
                </Stack>
              </Box>
            </Inline>

            {/* Category Summary Table */}
            <Box xcss={tableSectionStyles}>
              <Stack space="space.150">
                <Inline spread="space-between" alignBlock="center">
                  <Heading as="h2" size="small">
                    Knowledge categories
                  </Heading>
                  <Lozenge appearance={totals.totalItems > 0 ? 'success' : 'default'}>
                    {totals.totalItems > 0 ? `${totals.totalItems} Indexed` : 'Not Yet Synced'}
                  </Lozenge>
                </Inline>
                <DynamicTable
                  head={CATEGORY_TABLE_HEAD}
                  rows={categoryRows}
                  label="Registry categories overview"
                  emptyView={
                    <Text color="color.text.subtle">
                      No indexed items yet. Select &quot;Scan &amp; Sync Now&quot; to crawl Confluence and Jira.
                    </Text>
                  }
                />
              </Stack>
            </Box>
          </Stack>
        )}
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <GlobalPageApp />
  </React.StrictMode>
);
