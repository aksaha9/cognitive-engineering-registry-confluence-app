import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  Inline,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

/**
 * Compact summary card style for the Content Byline popup.
 * Uses ADS elevation and spacing tokens validated for Forge UI Kit `xcss`.
 */
const summaryCardStyles = xcss({
  backgroundColor: 'elevation.surface.sunken',
  padding: 'space.150',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.small',
});

/**
 * Content Byline Item shell (`confluence:contentBylineItem`).
 *
 * IMPORTANT ADS / UI KIT RULE:
 * Do NOT repeat the module title ("Cognitive Registry Check") as a heading here.
 * Confluence automatically renders the manifest `title` in the popup header chrome,
 * so adding a duplicate heading would clutter the compact byline view.
 */
const BylineApp = () => {
  const [statusData, setStatusData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState(null);

  /**
   * Fetches the placeholder indexing and duplicate-check status for the current
   * Confluence page from the `getPageRegistryStatus` backend resolver.
   */
  const loadStatus = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await invoke('getPageRegistryStatus');
      setStatusData(response);
    } catch (error) {
      setErrorMessage(
        error?.message || 'Unable to check registry status for this page.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const duplicateCount = Array.isArray(statusData?.potentialDuplicates)
    ? statusData.potentialDuplicates.length
    : 0;

  return (
    <Box padding="space.200">
      <Stack space="space.150">
        {isLoading ? (
          <Inline space="space.100" alignBlock="center">
            <Spinner size="small" />
            <Text color="color.text.subtle">Checking registry status...</Text>
          </Inline>
        ) : errorMessage ? (
          <SectionMessage appearance="error" title="Check failed">
            <Text>{errorMessage}</Text>
          </SectionMessage>
        ) : (
          <>
            {/* Compact Status Row */}
            <Inline spread="space-between" alignBlock="center">
              <Text weight="semibold">Index status</Text>
              <Lozenge appearance={statusData?.indexed ? 'success' : 'default'}>
                {statusData?.indexed ? 'Indexed' : 'Not Indexed (Stub)'}
              </Lozenge>
            </Inline>

            {/* Page Registry Metadata Summary */}
            <Box xcss={summaryCardStyles}>
              <Stack space="space.100">
                <Inline spread="space-between" alignBlock="center">
                  <Text size="small" color="color.text.subtle">
                    Category
                  </Text>
                  <Text size="small" weight="medium">
                    {statusData?.category || 'Unclassified'}
                  </Text>
                </Inline>

                <Inline spread="space-between" alignBlock="center">
                  <Text size="small" color="color.text.subtle">
                    Potential duplicates
                  </Text>
                  <Badge appearance="default">{duplicateCount}</Badge>
                </Inline>

                {statusData?.contentId && (
                  <Inline spread="space-between" alignBlock="center">
                    <Text size="small" color="color.text.subtle">
                      Page ID
                    </Text>
                    <Text size="small">{statusData.contentId}</Text>
                  </Inline>
                )}

                {statusData?.spaceKey && (
                  <Inline spread="space-between" alignBlock="center">
                    <Text size="small" color="color.text.subtle">
                      Space
                    </Text>
                    <Text size="small">{statusData.spaceKey}</Text>
                  </Inline>
                )}
              </Stack>
            </Box>

            <SectionMessage appearance="information" title="Phase 1 placeholder">
              <Text>
                {statusData?.message ||
                  'Duplicate prevention checks will run automatically once indexing is enabled.'}
              </Text>
            </SectionMessage>
          </>
        )}

        <Inline space="space.100" alignBlock="center">
          <Button appearance="subtle" onClick={loadStatus} isDisabled={isLoading}>
            Re-check
          </Button>
        </Inline>
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <BylineApp />
  </React.StrictMode>
);
