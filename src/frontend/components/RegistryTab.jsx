import React from 'react';
import {
  Badge,
  Box,
  Button,
  EmptyState,
  Heading,
  Inline,
  Link,
  LoadingButton,
  Lozenge,
  SectionMessage,
  Stack,
  Tag,
  TagGroup,
  Text,
  xcss,
} from '@forge/react';

/**
 * ADS-compliant card styles for the Knowledge Registry tile grid and drill-down.
 * Note: `xcss` is only applied to `Box` with verified design tokens.
 */
const categoryTileStyles = xcss({
  backgroundColor: 'elevation.surface',
  padding: 'space.200',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.small',
  minWidth: '280px',
  maxWidth: '400px',
  flexGrow: 1,
});

const subTopicCardStyles = xcss({
  backgroundColor: 'elevation.surface',
  padding: 'space.200',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.small',
});

const itemCardStyles = xcss({
  backgroundColor: 'elevation.surface.sunken',
  padding: 'space.150',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.small',
});

/**
 * Groups items inside the selected category by their clustered `subTopic`.
 * Largest sub-topic groups appear first, with `General` placed last so the
 * most specific clusters remain immediately scannable.
 */
function groupItemsBySubTopic(items) {
  const groups = new Map();

  for (const item of items) {
    const subTopic = item?.subTopic || 'General';
    if (!groups.has(subTopic)) {
      groups.set(subTopic, []);
    }
    groups.get(subTopic).push(item);
  }

  return Array.from(groups.entries()).sort((a, b) => {
    if (a[0] === 'General' && b[0] !== 'General') {
      return 1;
    }
    if (b[0] === 'General' && a[0] !== 'General') {
      return -1;
    }
    return b[1].length - a[1].length || a[0].localeCompare(b[0]);
  });
}

/**
 * Tab 1 — Knowledge Registry.
 * Renders a responsive grid of dynamic category tiles with top sub-topics and
 * switches into a grouped sub-topic drill-down view when a tile is explored.
 */
export const RegistryTab = ({
  categorySummary,
  items,
  hasSynced = false,
  selectedCategory,
  onSelectCategory,
  onClearCategory,
  onSyncNow,
  isSyncing,
}) => {
  const safeItems = Array.isArray(items) ? items : [];
  const rawCategories = Array.isArray(categorySummary) ? categorySummary : [];
  // Keep Uncategorized strictly at the end and omit it when its count is 0.
  const safeCategories = rawCategories
    .filter((entry) => entry.name !== 'Uncategorized' || entry.count > 0)
    .sort((a, b) => {
      if (a.name === 'Uncategorized' && b.name !== 'Uncategorized') {
        return 1;
      }
      if (b.name === 'Uncategorized' && a.name !== 'Uncategorized') {
        return -1;
      }
      return 0;
    });

  // Drill-down view for a single selected category
  if (selectedCategory) {
    const categoryItems = safeItems.filter((item) => item.category === selectedCategory);
    const subTopicGroups = groupItemsBySubTopic(categoryItems);
    const confluenceCount = categoryItems.filter((item) => item.type === 'confluence').length;
    const jiraCount = categoryItems.filter((item) => item.type === 'jira').length;

    return (
      <Stack space="space.200">
        <Inline spread="space-between" alignBlock="center" shouldWrap rowSpace="space.100">
          <Inline space="space.150" alignBlock="center" shouldWrap>
            <Button
              appearance="subtle"
              iconBefore="arrow-left"
              onClick={onClearCategory}
            >
              Back to All Categories
            </Button>
            <Heading as="h2" size="medium">
              {selectedCategory}
            </Heading>
          </Inline>
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Lozenge appearance="default">{`Confluence: ${confluenceCount}`}</Lozenge>
            <Lozenge appearance="inprogress">{`Jira: ${jiraCount}`}</Lozenge>
            <Badge appearance="primary" max={9999}>
              {categoryItems.length}
            </Badge>
          </Inline>
        </Inline>

        {subTopicGroups.length === 0 ? (
          <SectionMessage appearance="information" title="No items in this category">
            <Text>
              No indexed Confluence pages or Jira issues are currently assigned to {selectedCategory}.
            </Text>
          </SectionMessage>
        ) : (
          <Stack space="space.200">
            {subTopicGroups.map(([subTopic, groupItems]) => (
              <Box key={`subtopic-${subTopic}`} xcss={subTopicCardStyles}>
                <Stack space="space.150">
                  <Inline spread="space-between" alignBlock="center">
                    <Heading as="h3" size="small">
                      {subTopic}
                    </Heading>
                    <Badge appearance="default" max={9999}>
                      {groupItems.length}
                    </Badge>
                  </Inline>

                  <Stack space="space.100">
                    {groupItems.map((item) => (
                      <Box key={item.id} xcss={itemCardStyles}>
                        <Stack space="space.075">
                          <Inline space="space.100" alignBlock="center" shouldWrap>
                            <Lozenge appearance={item.type === 'jira' ? 'inprogress' : 'default'}>
                              {item.type === 'jira' ? 'Jira' : 'Confluence'}
                            </Lozenge>
                            {item.spaceOrProject && (
                              <Lozenge appearance="new">{item.spaceOrProject}</Lozenge>
                            )}
                            {item.type === 'jira' && item.sourceId && (
                              <Text size="small" color="color.text.subtle">
                                {item.sourceId}
                              </Text>
                            )}
                          </Inline>

                          {item.url ? (
                            <Link href={item.url} openNewTab>
                              {item.title}
                            </Link>
                          ) : (
                            <Text weight="semibold">{item.title}</Text>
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
                </Stack>
              </Box>
            ))}
          </Stack>
        )}
      </Stack>
    );
  }

  // Empty state before the first crawl runs (when no configured categories are ready)
  if (!hasSynced && safeItems.length === 0 && safeCategories.length === 0) {
    return (
      <Stack space="space.200" alignInline="center">
        <EmptyState
          header="No engineering knowledge indexed yet"
          description="Run a scan to index Confluence pages and Jira issues into categorized knowledge tiles and sub-topics."
        />
        <LoadingButton
          appearance="primary"
          isLoading={isSyncing}
          onClick={onSyncNow}
        >
          Scan &amp; Sync Now
        </LoadingButton>
      </Stack>
    );
  }

  // Responsive grid of dynamic Category Tiles (includes 0-match configured categories)
  return (
    <Inline space="space.200" rowSpace="space.200" shouldWrap alignBlock="stretch">
      {safeCategories.map((entry) => {
        const isEmpty = entry.count === 0;
        const topSubTopics = (entry.subTopics || []).slice(0, 3);

        return (
          <Box key={`cat-tile-${entry.name}`} xcss={categoryTileStyles}>
            <Stack space="space.150">
              <Inline spread="space-between" alignBlock="center">
                <Heading as="h3" size="small">
                  {entry.name}
                </Heading>
                <Badge appearance={isEmpty ? 'default' : 'primary'} max={9999}>
                  {entry.count}
                </Badge>
              </Inline>

              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Lozenge appearance="default">{`Confluence: ${entry.confluenceCount}`}</Lozenge>
                <Lozenge appearance="inprogress">{`Jira: ${entry.jiraCount}`}</Lozenge>
              </Inline>

              {isEmpty ? (
                <Text size="small" color="color.text.subtle">
                  No matching pages or tickets yet
                </Text>
              ) : (
                topSubTopics.length > 0 && (
                  <TagGroup>
                    {topSubTopics.map((sub) => (
                      <Tag
                        key={`${entry.name}-${sub.name}`}
                        text={`${sub.name} (${sub.count})`}
                        color="blueLight"
                      />
                    ))}
                  </TagGroup>
                )
              )}

              <Inline alignInline="start">
                {isEmpty ? (
                  <Button appearance="subtle" isDisabled>
                    No items yet
                  </Button>
                ) : (
                  <Button
                    appearance="default"
                    iconAfter="arrow-right"
                    onClick={() => onSelectCategory(entry.name)}
                  >
                    Explore Category
                  </Button>
                )}
              </Inline>
            </Stack>
          </Box>
        );
      })}
    </Inline>
  );
};
