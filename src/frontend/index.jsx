import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  Heading,
  Inline,
  LoadingButton,
  Lozenge,
  SectionMessage,
  SectionMessageAction,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  xcss,
} from '@forge/react';
import { invoke, rovo } from '@forge/bridge';
import { RegistryTab } from './components/RegistryTab';
import { SearchOverlapTab } from './components/SearchOverlapTab';
import { ConfigTab } from './components/ConfigTab';

/**
 * Container and KPI card styles powered strictly by Atlassian Design System tokens.
 * Remember: `xcss` is supported only on `Box` and `Pressable` in Forge UI Kit.
 */
const pageContainerStyles = xcss({
  paddingBlock: 'space.250',
  paddingInline: 'space.200',
});

const kpiCardStyles = xcss({
  backgroundColor: 'elevation.surface',
  padding: 'space.200',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.small',
  minWidth: '170px',
  flexGrow: 1,
});

function formatTimestamp(isoString) {
  if (!isoString) {
    return 'Never synced';
  }
  const date = new Date(isoString);
  return Number.isNaN(date.getTime()) ? isoString : date.toLocaleString();
}

/**
 * Full interactive Global Page for Cognitive Engineering Registry (`confluence:globalPage`).
 * Hosts the header status bar, exact-number KPI summary row (avoiding Badge 99+ truncation),
 * and 3-tab navigation (Knowledge Registry, Search & Overlap Radar, Configuration).
 */
const GlobalPageApp = () => {
  const [state, setState] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [rovoError, setRovoError] = useState(null);
  const [warningsDismissed, setWarningsDismissed] = useState(false);
  const [activeTab, setActiveTab] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState(null);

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
    setWarningsDismissed(false);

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

  const handleSavedAndSynced = useCallback((nextState) => {
    if (nextState && !nextState.error) {
      setState(nextState);
      setWarningsDismissed(false);
      setSelectedCategory(null);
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

  return (
    <Box xcss={pageContainerStyles}>
      <Stack space="space.300">
        {/* Header & Status Bar */}
        <Inline
          space="space.200"
          rowSpace="space.150"
          spread="space-between"
          alignBlock="center"
          shouldWrap
        >
          <Stack space="space.050">
            <Heading as="h1" size="large">
              Cognitive Engineering Registry
            </Heading>
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Text size="small" color="color.text.subtle">
                {`Last synced: ${formatTimestamp(index?.lastSyncedAt)}`}
              </Text>
              <Lozenge appearance="inprogress">
                {`Schedule: ${config?.crawlFrequency || 'hourly'}`}
              </Lozenge>
            </Inline>
          </Stack>

          <Inline space="space.100" rowSpace="space.100" alignBlock="center" shouldWrap>
            <Button appearance="default" onClick={handleOpenRovo}>
              Ask Rovo Agent
            </Button>
            <LoadingButton
              appearance="primary"
              isLoading={isSyncing}
              isDisabled={isLoading}
              onClick={handleSyncNow}
            >
              Scan &amp; Sync Now
            </LoadingButton>
          </Inline>
        </Inline>

        {/* Dismissible Sync Warnings */}
        {warnings.length > 0 && !warningsDismissed && (
          <SectionMessage
            appearance="warning"
            title="Sync warnings"
            actions={
              <SectionMessageAction onClick={() => setWarningsDismissed(true)}>
                Dismiss
              </SectionMessageAction>
            }
          >
            <Stack space="space.050">
              {warnings.map((warning, idx) => (
                <Text key={`warning-${idx}`}>{warning}</Text>
              ))}
            </Stack>
          </SectionMessage>
        )}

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

        {isLoading ? (
          <Box padding="space.200">
            <Inline space="space.100" alignBlock="center">
              <Spinner size="medium" />
              <Text color="color.text.subtle">Loading registry state...</Text>
            </Inline>
          </Box>
        ) : (
          <Stack space="space.300">
            {/* Exact-Count KPI Summary Row (never truncates at 99+) */}
            <Inline space="space.200" shouldWrap rowSpace="space.200">
              <Box xcss={kpiCardStyles}>
                <Stack space="space.050">
                  <Text size="small" color="color.text.subtle">
                    Indexed Confluence Pages
                  </Text>
                  <Heading as="span" size="large">
                    {String(totals.indexedPages)}
                  </Heading>
                </Stack>
              </Box>

              <Box xcss={kpiCardStyles}>
                <Stack space="space.050">
                  <Text size="small" color="color.text.subtle">
                    Indexed Jira Issues
                  </Text>
                  <Heading as="span" size="large">
                    {String(totals.indexedIssues)}
                  </Heading>
                </Stack>
              </Box>

              <Box xcss={kpiCardStyles}>
                <Stack space="space.050">
                  <Text size="small" color="color.text.subtle">
                    Configured Categories
                  </Text>
                  <Heading as="span" size="large">
                    {String(config?.categories?.length ?? totals.categories)}
                  </Heading>
                </Stack>
              </Box>

              <Box xcss={kpiCardStyles}>
                <Stack space="space.050">
                  <Text size="small" color="color.text.subtle">
                    Potential Overlaps
                  </Text>
                  <Heading as="span" size="large">
                    {String(totals.duplicateAlerts)}
                  </Heading>
                </Stack>
              </Box>
            </Inline>

            {/* 3-Tab Navigation */}
            <Tabs
              id="cer-registry-tabs"
              selected={activeTab}
              onChange={(indexValue) => setActiveTab(indexValue)}
            >
              <TabList>
                <Tab>Knowledge Registry</Tab>
                <Tab>Search &amp; Overlap Radar</Tab>
                <Tab>Configuration</Tab>
              </TabList>

              <TabPanel>
                <Box paddingBlockStart="space.200">
                  <RegistryTab
                    categorySummary={index?.categorySummary || []}
                    items={index?.items || []}
                    hasSynced={Boolean(index?.lastSyncedAt)}
                    selectedCategory={selectedCategory}
                    onSelectCategory={(name) => setSelectedCategory(name)}
                    onClearCategory={() => setSelectedCategory(null)}
                    onSyncNow={handleSyncNow}
                    isSyncing={isSyncing}
                  />
                </Box>
              </TabPanel>

              <TabPanel>
                <Box paddingBlockStart="space.200">
                  <SearchOverlapTab
                    categorySummary={index?.categorySummary || []}
                    overlaps={index?.overlaps || []}
                  />
                </Box>
              </TabPanel>

              <TabPanel>
                <Box paddingBlockStart="space.200">
                  <ConfigTab
                    config={config}
                    onSavedAndSynced={handleSavedAndSynced}
                  />
                </Box>
              </TabPanel>
            </Tabs>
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
