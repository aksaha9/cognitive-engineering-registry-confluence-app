import React, { useCallback, useMemo, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Heading,
  Inline,
  Label,
  Link,
  LoadingButton,
  Lozenge,
  SectionMessage,
  Select,
  Stack,
  Tag,
  TagGroup,
  Text,
  Textfield,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const panelStyles = xcss({
  backgroundColor: 'elevation.surface',
  padding: 'space.200',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.small',
});

const matchCardStyles = xcss({
  backgroundColor: 'elevation.surface.sunken',
  padding: 'space.150',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.small',
});

const filterFieldStyles = xcss({
  minWidth: '180px',
  flexGrow: 1,
});

const searchFieldStyles = xcss({
  minWidth: '280px',
  flexGrow: 2,
});

const SOURCE_OPTIONS = [
  { label: 'All Sources', value: 'all' },
  { label: 'Confluence', value: 'confluence' },
  { label: 'Jira', value: 'jira' },
];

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
 * Groups search results by `Category / Sub-Topic` for fast cross-product scanning.
 */
function groupResultsByTopic(results) {
  const groups = new Map();

  for (const item of results) {
    const label = `${item.category || 'Uncategorized'} / ${item.subTopic || 'General'}`;
    if (!groups.has(label)) {
      groups.set(label, []);
    }
    groups.get(label).push(item);
  }

  return Array.from(groups.entries());
}

/**
 * Tab 2 — Cross-Product Search & Overlap Radar.
 * Provides live keyword + source + category search against `searchRegistry`,
 * plus the `detectOverlaps` duplicate-pair radar below the search panel.
 */
export const SearchOverlapTab = ({ categorySummary, overlaps }) => {
  const [query, setQuery] = useState('');
  const [sourceOption, setSourceOption] = useState(SOURCE_OPTIONS[0]);
  const [categoryOption, setCategoryOption] = useState({
    label: 'All Categories',
    value: 'all',
  });
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [searchResults, setSearchResults] = useState(null);

  const safeOverlaps = Array.isArray(overlaps) ? overlaps : [];

  const categoryOptions = useMemo(() => {
    const list = Array.isArray(categorySummary) ? categorySummary : [];
    return [
      { label: 'All Categories', value: 'all' },
      ...list.map((entry) => ({ label: entry.name, value: entry.name })),
    ];
  }, [categorySummary]);

  const handleSearch = useCallback(async () => {
    setIsSearching(true);
    setSearchError(null);

    try {
      const response = await invoke('searchRegistry', {
        query: query.trim(),
        type: sourceOption?.value === 'all' ? null : sourceOption?.value,
        category: categoryOption?.value === 'all' ? null : categoryOption?.value,
        limit: 30,
      });

      if (response?.error) {
        setSearchError(response.error);
      } else {
        setSearchResults(Array.isArray(response?.results) ? response.results : []);
      }
    } catch (error) {
      setSearchError(error?.message || 'Search failed. Please try again.');
    } finally {
      setIsSearching(false);
    }
  }, [query, sourceOption, categoryOption]);

  const handleClear = useCallback(() => {
    setQuery('');
    setSourceOption(SOURCE_OPTIONS[0]);
    setCategoryOption({ label: 'All Categories', value: 'all' });
    setSearchResults(null);
    setSearchError(null);
  }, []);

  const groupedResults = searchResults ? groupResultsByTopic(searchResults) : [];

  return (
    <Stack space="space.300">
      {/* Search Bar & Filters */}
      <Box xcss={panelStyles}>
        <Stack space="space.200">
          <Heading as="h2" size="small">
            Cross-product search
          </Heading>

          <Inline space="space.150" alignBlock="end" shouldWrap rowSpace="space.150">
            <Box xcss={searchFieldStyles}>
              <Stack space="space.050">
                <Label labelFor="cer-search-input">Search Confluence &amp; Jira</Label>
                <Textfield
                  id="cer-search-input"
                  name="query"
                  placeholder="Search by keyword, service, RFC, or topic..."
                  value={query}
                  onChange={(event) => setQuery(event?.target?.value ?? '')}
                />
              </Stack>
            </Box>

            <Box xcss={filterFieldStyles}>
              <Stack space="space.050">
                <Label labelFor="cer-source-select">Source</Label>
                <Select
                  inputId="cer-source-select"
                  options={SOURCE_OPTIONS}
                  value={sourceOption}
                  onChange={(option) => setSourceOption(option || SOURCE_OPTIONS[0])}
                />
              </Stack>
            </Box>

            <Box xcss={filterFieldStyles}>
              <Stack space="space.050">
                <Label labelFor="cer-category-select">Category</Label>
                <Select
                  inputId="cer-category-select"
                  options={categoryOptions}
                  value={categoryOption}
                  onChange={(option) =>
                    setCategoryOption(option || { label: 'All Categories', value: 'all' })
                  }
                />
              </Stack>
            </Box>

            <Inline space="space.100" alignBlock="center">
              <LoadingButton
                appearance="primary"
                isLoading={isSearching}
                onClick={handleSearch}
              >
                Search
              </LoadingButton>
              <Button
                appearance="subtle"
                onClick={handleClear}
                isDisabled={isSearching}
              >
                Clear
              </Button>
            </Inline>
          </Inline>

          {searchError && (
            <SectionMessage appearance="error" title="Search error">
              <Text>{searchError}</Text>
            </SectionMessage>
          )}

          {searchResults !== null && (
            <Stack space="space.150">
              <Inline spread="space-between" alignBlock="center">
                <Text size="small" weight="semibold">
                  {`Matching results (${searchResults.length})`}
                </Text>
              </Inline>

              {searchResults.length === 0 ? (
                <SectionMessage appearance="information" title="No matching items">
                  <Text>
                    Try broader keywords or switch the source or category filter to All.
                  </Text>
                </SectionMessage>
              ) : (
                <Stack space="space.200">
                  {groupedResults.map(([groupLabel, items]) => (
                    <Stack key={`search-group-${groupLabel}`} space="space.100">
                      <Inline space="space.100" alignBlock="center">
                        <Heading as="h3" size="xsmall">
                          {groupLabel}
                        </Heading>
                        <Badge appearance="default" max={9999}>
                          {items.length}
                        </Badge>
                      </Inline>

                      {items.map((item) => (
                        <Box key={`search-item-${item.id}`} xcss={matchCardStyles}>
                          <Stack space="space.075">
                            <Inline spread="space-between" alignBlock="center" shouldWrap>
                              <Inline space="space.100" alignBlock="center" shouldWrap>
                                <Lozenge
                                  appearance={item.type === 'jira' ? 'inprogress' : 'default'}
                                >
                                  {item.type === 'jira' ? 'Jira' : 'Confluence'}
                                </Lozenge>
                                {item.spaceOrProject && (
                                  <Lozenge appearance="new">{item.spaceOrProject}</Lozenge>
                                )}
                              </Inline>
                              {item.matchScore > 0 && (
                                <Badge appearance="primary" max={9999}>
                                  {`Score ${item.matchScore}`}
                                </Badge>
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
                  ))}
                </Stack>
              )}
            </Stack>
          )}
        </Stack>
      </Box>

      {/* Overlap Radar */}
      <Box xcss={panelStyles}>
        <Stack space="space.200">
          <Inline spread="space-between" alignBlock="center">
            <Heading as="h2" size="small">
              Detected Overlaps &amp; Potential Duplicates
            </Heading>
            <Badge
              appearance={safeOverlaps.length > 0 ? 'important' : 'default'}
              max={9999}
            >
              {safeOverlaps.length}
            </Badge>
          </Inline>

          {safeOverlaps.length === 0 ? (
            <SectionMessage appearance="success" title="No strong overlaps detected">
              <Text>
                Your indexed Confluence pages and Jira issues currently have no high-overlap duplicate pairs.
              </Text>
            </SectionMessage>
          ) : (
            <Stack space="space.150">
              {safeOverlaps.map((pair, idx) => (
                <Box
                  key={`overlap-${pair.itemA?.id}-${pair.itemB?.id}-${idx}`}
                  xcss={matchCardStyles}
                >
                  <Stack space="space.100">
                    <Inline spread="space-between" alignBlock="center" shouldWrap>
                      <Lozenge appearance={getRiskAppearance(pair.riskLevel)}>
                        {`${pair.riskLevel || 'Medium'} Risk`}
                      </Lozenge>
                      <Badge
                        appearance={pair.score >= 60 ? 'important' : 'primary'}
                        max={9999}
                      >
                        {`${pair.score}% overlap`}
                      </Badge>
                    </Inline>

                    <Stack space="space.075">
                      <Inline space="space.100" alignBlock="center" shouldWrap>
                        <Lozenge
                          appearance={pair.itemA?.type === 'jira' ? 'inprogress' : 'default'}
                        >
                          {pair.itemA?.type === 'jira' ? 'Jira' : 'Confluence'}
                        </Lozenge>
                        {pair.itemA?.spaceOrProject && (
                          <Lozenge appearance="new">{pair.itemA.spaceOrProject}</Lozenge>
                        )}
                        {pair.itemA?.url ? (
                          <Link href={pair.itemA.url} openNewTab>
                            {pair.itemA.title}
                          </Link>
                        ) : (
                          <Text weight="medium">{pair.itemA?.title}</Text>
                        )}
                      </Inline>

                      <Inline space="space.100" alignBlock="center" shouldWrap>
                        <Lozenge
                          appearance={pair.itemB?.type === 'jira' ? 'inprogress' : 'default'}
                        >
                          {pair.itemB?.type === 'jira' ? 'Jira' : 'Confluence'}
                        </Lozenge>
                        {pair.itemB?.spaceOrProject && (
                          <Lozenge appearance="new">{pair.itemB.spaceOrProject}</Lozenge>
                        )}
                        {pair.itemB?.url ? (
                          <Link href={pair.itemB.url} openNewTab>
                            {pair.itemB.title}
                          </Link>
                        ) : (
                          <Text weight="medium">{pair.itemB?.title}</Text>
                        )}
                      </Inline>
                    </Stack>

                    {Array.isArray(pair.sharedTerms) && pair.sharedTerms.length > 0 && (
                      <TagGroup>
                        {pair.sharedTerms.slice(0, 4).map((term) => (
                          <Tag
                            key={`${idx}-${term}`}
                            text={term}
                            color="purpleLight"
                          />
                        ))}
                      </TagGroup>
                    )}
                  </Stack>
                </Box>
              ))}
            </Stack>
          )}
        </Stack>
      </Box>
    </Stack>
  );
};
