import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const summaryCardStyles = xcss({
  backgroundColor: 'elevation.surface.sunken',
  padding: 'space.150',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.small',
});

const relatedItemStyles = xcss({
  backgroundColor: 'elevation.surface',
  padding: 'space.100',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.small',
});

function getRiskAppearance(riskLevel) {
  if (riskLevel === 'High') {
    return 'removed';
  }
  if (riskLevel === 'Medium') {
    return 'moved';
  }
  return 'success';
}

/**
 * Content Byline Item (`confluence:contentBylineItem`).
 * Wired to `getPageAnalysis` for Phase 2 live smoke-testing.
 * Note: intentionally does NOT repeat the manifest module title as a heading.
 */
const BylineApp = () => {
  const [analysis, setAnalysis] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState(null);

  const loadAnalysis = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await invoke('getPageAnalysis');
      if (response?.error) {
        setErrorMessage(response.error);
      } else {
        setAnalysis(response);
      }
    } catch (error) {
      setErrorMessage(error?.message || 'Unable to analyze this page right now.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalysis();
  }, [loadAnalysis]);

  const relatedItems = Array.isArray(analysis?.relatedItems) ? analysis.relatedItems : [];

  return (
    <Box padding="space.200">
      <Stack space="space.150">
        {isLoading ? (
          <Inline space="space.100" alignBlock="center">
            <Spinner size="small" />
            <Text color="color.text.subtle">Analyzing page and checking overlaps...</Text>
          </Inline>
        ) : errorMessage ? (
          <SectionMessage appearance="error" title="Analysis failed">
            <Text>{errorMessage}</Text>
          </SectionMessage>
        ) : (
          <>
            <Inline spread="space-between" alignBlock="center">
              <Text weight="semibold">Duplicate risk</Text>
              <Lozenge appearance={getRiskAppearance(analysis?.riskLevel)}>
                {analysis?.riskLevel || 'Low'}
              </Lozenge>
            </Inline>

            <Box xcss={summaryCardStyles}>
              <Stack space="space.100">
                <Inline spread="space-between" alignBlock="center">
                  <Text size="small" color="color.text.subtle">
                    Category
                  </Text>
                  <Text size="small" weight="medium">
                    {analysis?.category || 'Uncategorized'}
                  </Text>
                </Inline>

                <Inline spread="space-between" alignBlock="center">
                  <Text size="small" color="color.text.subtle">
                    Sub-topic
                  </Text>
                  <Text size="small">{analysis?.subTopic || 'General'}</Text>
                </Inline>

                <Inline spread="space-between" alignBlock="center">
                  <Text size="small" color="color.text.subtle">
                    Recommendation
                  </Text>
                  <Lozenge appearance="default">
                    {analysis?.recommendation || 'Safe to Create'}
                  </Lozenge>
                </Inline>

                <Inline spread="space-between" alignBlock="center">
                  <Text size="small" color="color.text.subtle">
                    Related matches
                  </Text>
                  <Badge appearance={relatedItems.length > 0 ? 'primary' : 'default'}>
                    {relatedItems.length}
                  </Badge>
                </Inline>
              </Stack>
            </Box>

            {relatedItems.length > 0 ? (
              <Stack space="space.075">
                <Text size="small" weight="semibold">
                  Top related pages &amp; tickets
                </Text>
                {relatedItems.slice(0, 3).map((item) => (
                  <Box key={item.id} xcss={relatedItemStyles}>
                    <Stack space="space.050">
                      <Inline spread="space-between" alignBlock="center">
                        <Lozenge appearance={item.type === 'jira' ? 'inprogress' : 'default'}>
                          {item.type === 'jira' ? item.sourceId : 'Confluence'}
                        </Lozenge>
                        <Badge appearance={item.score >= 60 ? 'important' : 'default'}>
                          {`${item.score}%`}
                        </Badge>
                      </Inline>
                      {item.url ? (
                        <Link href={item.url} openNewTab>
                          {item.title}
                        </Link>
                      ) : (
                        <Text size="small" weight="medium">
                          {item.title}
                        </Text>
                      )}
                    </Stack>
                  </Box>
                ))}
              </Stack>
            ) : (
              <SectionMessage appearance="success" title="No strong overlaps found">
                <Text>This page does not closely overlap with existing indexed items.</Text>
              </SectionMessage>
            )}
          </>
        )}

        <Inline space="space.100" alignBlock="center">
          <Button appearance="subtle" onClick={loadAnalysis} isDisabled={isLoading}>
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
