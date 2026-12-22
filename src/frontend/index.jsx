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
 * Container styles using Atlassian Design System (ADS) tokens.
 * Remember: in Forge UI Kit, `xcss` is only supported on `Box` and `Pressable`,
 * and border radius uses `radius.*` (never the deprecated `border.radius`).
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

/**
 * DynamicTable column definitions.
 * Each cell's `key` in `rows` must match a column `key` defined here.
 */
const CATEGORY_TABLE_HEAD = {
  cells: [
    { key: 'name', content: 'Category', isSortable: true },
    { key: 'count', content: 'Indexed Items' },
    { key: 'status', content: 'Status' },
  ],
};

/**
 * Global Page shell for the Cognitive Engineering Registry (`confluence:globalPage`).
 *
 * Unlike chrome-titled modules (such as `confluence:contentBylineItem`), Confluence
 * does not display the manifest title above global page content, so rendering a
 * top-level `Heading` here follows Atlassian Design System layout guidance.
 */
const GlobalPageApp = () => {
  const [overview, setOverview] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState(null);
  const [rovoError, setRovoError] = useState(null);

  /**
   * Calls the backend resolver `getRegistryOverview` via Forge Bridge.
   * Wrapping this in `useCallback` lets both initial mount and the Refresh button
   * reuse the exact same loading/error flow.
   */
  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await invoke('getRegistryOverview');
      setOverview(response);
    } catch (error) {
      setErrorMessage(
        error?.message || 'Unable to load registry overview. Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Opens the registered Rovo agent in the Confluence chat sidebar if Rovo is
   * enabled on the current tenant. Must match `key` and `name` in manifest.yml.
   */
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
      setRovoError(
        error?.message || 'Unable to open the Rovo agent right now.'
      );
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  // Transform category objects into the `{ key, cells }` structure required by DynamicTable.
  const categoryRows = (overview?.categories || []).map((category) => ({
    key: category.id,
    cells: [
      { key: 'name', content: <Text weight="medium">{category.name}</Text> },
      { key: 'count', content: <Badge appearance="default">{category.count}</Badge> },
      {
        key: 'status',
        content: <Lozenge appearance="default">{category.status}</Lozenge>,
      },
    ],
  }));

  const totals = overview?.totals || {
    indexedPages: 0,
    indexedIssues: 0,
    categories: 0,
    duplicateAlerts: 0,
  };

  return (
    <Box xcss={pageContainerStyles}>
      <Stack space="space.300">
        {/* Page Header */}
        <Inline spread="space-between" alignBlock="center" shouldWrap rowSpace="space.150">
          <Stack space="space.050">
            <Heading as="h1" size="large">
              Cognitive Engineering Registry
            </Heading>
            <Text color="color.text.subtle">
              Central map of engineering docs, architecture decisions, and active initiatives across Confluence and Jira.
            </Text>
          </Stack>
          <Inline space="space.100" alignBlock="center">
            <Button appearance="default" onClick={handleOpenRovo}>
              Ask Rovo Agent
            </Button>
            <Button appearance="primary" onClick={loadOverview} isDisabled={isLoading}>
              Refresh Status
            </Button>
          </Inline>
        </Inline>

        {/* Phase 1 Status Notice */}
        <SectionMessage appearance="information" title="Phase 1 shell ready">
          <Text>
            {overview?.message ||
              'Manifest wiring, Rovo agent actions, and hourly trigger stubs are in place. Background indexing will be enabled in a later phase.'}
          </Text>
        </SectionMessage>

        {/* Error Messages */}
        {errorMessage && (
          <SectionMessage appearance="error" title="Could not load registry status">
            <Text>{errorMessage}</Text>
          </SectionMessage>
        )}

        {rovoError && (
          <SectionMessage appearance="warning" title="Rovo agent unavailable">
            <Text>{rovoError}</Text>
          </SectionMessage>
        )}

        {/* Loading Indicator vs Dashboard Content */}
        {isLoading ? (
          <Box padding="space.200">
            <Inline space="space.100" alignBlock="center">
              <Spinner size="medium" />
              <Text color="color.text.subtle">Loading registry overview...</Text>
            </Inline>
          </Box>
        ) : (
          <Stack space="space.300">
            {/* Summary Metric Cards */}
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
                    Knowledge Categories
                  </Text>
                  <Badge appearance="default">{totals.categories}</Badge>
                </Stack>
              </Box>
              <Box xcss={metricCardStyles}>
                <Stack space="space.075">
                  <Text size="small" color="color.text.subtle">
                    Duplicate Alerts
                  </Text>
                  <Badge appearance="default">{totals.duplicateAlerts}</Badge>
                </Stack>
              </Box>
            </Inline>

            {/* Category Breakdown Table */}
            <Box xcss={tableSectionStyles}>
              <Stack space="space.150">
                <Inline spread="space-between" alignBlock="center">
                  <Heading as="h2" size="small">
                    Knowledge categories
                  </Heading>
                  <Lozenge appearance="inprogress">
                    {overview?.status === 'stub' ? 'Stub Mode' : 'Active'}
                  </Lozenge>
                </Inline>
                <DynamicTable
                  head={CATEGORY_TABLE_HEAD}
                  rows={categoryRows}
                  label="Registry categories overview"
                  emptyView={<Text color="color.text.subtle">No categories indexed yet.</Text>}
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
