import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Inline,
  Link,
  LoadingButton,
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
  padding: 'space.150',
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

function getRecommendationAppearance(recommendation) {
  if (recommendation === 'Edit Existing') {
    return 'removed';
  }
  if (recommendation === 'Create Complementary') {
    return 'moved';
  }
  return 'success';
}

/**
 * Polished Content Byline Item (`confluence:contentBylineItem`).
 * Displays duplicate risk, category, sub-topic, recommendation, and clickable
 * related Confluence/Jira matches. Does NOT repeat the manifest module title.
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
        {isLoading && !analysis ? (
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
            {/* Summary Header */}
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
                  <Lozenge appearance={getRecommendationAppearance(analysis?.recommendation)}>
                    {analysis?.recommendation || 'Safe to Create'}
                  </Lozenge>
                </Inline>

                <Inline spread="space-between" alignBlock="center">
                  <Text size="small" color="color.text.subtle">
                    Related matches
                  </Text>
                  <Badge
                    appearance={relatedItems.length > 0 ? 'primary' : 'default'}
                    max={9999}
                  >
                    {relatedItems.length}
                  </Badge>
                </Inline>
              </Stack>
            </Box>

            {/* Related Confluence Pages & Jira Issues */}
            {relatedItems.length > 0 ? (
              <Stack space="space.100">
                <Text size="small" weight="semibold">
                  Related pages &amp; tickets
                </Text>
                {relatedItems.map((item) => (
                  <Box key={item.id} xcss={relatedItemStyles}>
                    <Stack space="space.075">
                      <Inline spread="space-between" alignBlock="center" shouldWrap>
                        <Inline space="space.075" alignBlock="center" shouldWrap>
                          <Lozenge appearance={item.type === 'jira' ? 'inprogress' : 'default'}>
                            {item.type === 'jira' ? item.sourceId || 'Jira' : 'Confluence'}
                          </Lozenge>
                          {item.spaceOrProject && (
                            <Lozenge appearance="new">{item.spaceOrProject}</Lozenge>
                          )}
                        </Inline>
                        <Badge
                          appearance={item.score >= 60 ? 'important' : 'primary'}
                          max={9999}
                        >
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

                      {item.excerpt && (
                        <Text size="small" color="color.text.subtle" maxLines={2}>
                          {item.excerpt}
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
          <LoadingButton
            appearance="subtle"
            isLoading={isLoading}
            onClick={loadAnalysis}
          >
            Re-check
          </LoadingButton>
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
