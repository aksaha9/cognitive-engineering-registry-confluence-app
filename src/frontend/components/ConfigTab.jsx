import React, { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Button,
  Heading,
  HelperMessage,
  Inline,
  Label,
  LoadingButton,
  SectionMessage,
  Select,
  Stack,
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

const categoryRowStyles = xcss({
  backgroundColor: 'elevation.surface.sunken',
  padding: 'space.150',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.small',
});

const fieldGrowStyles = xcss({
  minWidth: '220px',
  flexGrow: 1,
});

const FREQUENCY_OPTIONS = [
  { label: 'Hourly (recommended)', value: 'hourly' },
  { label: 'Daily', value: 'daily' },
  { label: 'Manual only', value: 'manual' },
];

function parseCommaList(text) {
  return String(text || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function slugifyId(name) {
  return (
    String(name || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `custom-${Date.now()}`
  );
}

function hydrateCategories(config) {
  const list = Array.isArray(config?.categories) ? config.categories : [];
  return list.map((cat) => ({
    id: cat.id,
    name: cat.name,
    keywordsText: Array.isArray(cat.keywords) ? cat.keywords.join(', ') : '',
  }));
}

/**
 * Tab 3 — Configuration.
 * Manages crawl frequency, Confluence/Jira scope filters, and editable broad
 * engineering categories. "Save & Re-Index" persists `cer:config` via
 * `saveConfig` and immediately runs `syncNow` so the registry updates live.
 */
export const ConfigTab = ({ config, onSavedAndSynced }) => {
  const [frequencyOption, setFrequencyOption] = useState(FREQUENCY_OPTIONS[0]);
  const [confluenceSpacesText, setConfluenceSpacesText] = useState('');
  const [jiraProjectsText, setJiraProjectsText] = useState('');
  const [categories, setCategories] = useState([]);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryKeywords, setNewCategoryKeywords] = useState('');
  const [addError, setAddError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState(null);

  // Sync local form state whenever the persisted config updates.
  useEffect(() => {
    if (!config) {
      return;
    }

    const matchedFreq =
      FREQUENCY_OPTIONS.find((opt) => opt.value === config.crawlFrequency) ||
      FREQUENCY_OPTIONS[0];
    setFrequencyOption(matchedFreq);
    setConfluenceSpacesText((config.confluenceSpaces || []).join(', '));
    setJiraProjectsText((config.jiraProjects || []).join(', '));
    setCategories(hydrateCategories(config));
  }, [config]);

  const handleKeywordsChange = useCallback((categoryId, nextText) => {
    setCategories((prev) =>
      prev.map((cat) =>
        cat.id === categoryId ? { ...cat, keywordsText: nextText } : cat
      )
    );
  }, []);

  const handleRemoveCategory = useCallback((categoryId) => {
    setCategories((prev) => prev.filter((cat) => cat.id !== categoryId));
  }, []);

  const handleAddCategory = useCallback(() => {
    const trimmedName = newCategoryName.trim();
    if (!trimmedName) {
      setAddError('Enter a category name before adding.');
      return;
    }

    const duplicate = categories.some(
      (cat) => cat.name.toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicate) {
      setAddError(`Category "${trimmedName}" already exists.`);
      return;
    }

    const id = slugifyId(trimmedName);
    setCategories((prev) => [
      ...prev,
      {
        id,
        name: trimmedName,
        keywordsText: newCategoryKeywords.trim(),
      },
    ]);
    setNewCategoryName('');
    setNewCategoryKeywords('');
    setAddError(null);
  }, [newCategoryName, newCategoryKeywords, categories]);

  const handleSaveAndReindex = useCallback(async () => {
    setIsSaving(true);
    setSaveFeedback(null);

    try {
      const payload = {
        crawlFrequency: frequencyOption?.value || 'hourly',
        confluenceSpaces: parseCommaList(confluenceSpacesText),
        jiraProjects: parseCommaList(jiraProjectsText),
        categories: categories.map((cat) => ({
          id: cat.id,
          name: cat.name,
          keywords: parseCommaList(cat.keywordsText),
        })),
      };

      const saveResponse = await invoke('saveConfig', payload);
      if (saveResponse?.error) {
        setSaveFeedback({ appearance: 'error', title: 'Save failed', text: saveResponse.error });
        return;
      }

      const syncResponse = await invoke('syncNow');
      if (syncResponse?.error) {
        setSaveFeedback({
          appearance: 'warning',
          title: 'Configuration saved, re-index failed',
          text: syncResponse.error,
        });
        if (typeof onSavedAndSynced === 'function') {
          onSavedAndSynced(saveResponse);
        }
        return;
      }

      if (typeof onSavedAndSynced === 'function') {
        onSavedAndSynced(syncResponse);
      }

      const configuredCount =
        syncResponse?.config?.categories?.length ?? payload.categories.length;

      setSaveFeedback({
        appearance: 'success',
        title: 'Configuration saved and registry re-indexed',
        text: `Indexed ${syncResponse?.index?.totals?.totalItems || 0} items across ${configuredCount} configured categories.`,
      });
    } catch (error) {
      setSaveFeedback({
        appearance: 'error',
        title: 'Save & Re-Index failed',
        text: error?.message || 'Unable to save configuration right now.',
      });
    } finally {
      setIsSaving(false);
    }
  }, [
    frequencyOption,
    confluenceSpacesText,
    jiraProjectsText,
    categories,
    onSavedAndSynced,
  ]);

  return (
    <Stack space="space.300">
      {saveFeedback && (
        <SectionMessage appearance={saveFeedback.appearance} title={saveFeedback.title}>
          <Text>{saveFeedback.text}</Text>
        </SectionMessage>
      )}

      {/* Schedule & Scope Filters */}
      <Box xcss={panelStyles}>
        <Stack space="space.200">
          <Heading as="h2" size="small">
            Crawl schedule &amp; scope filters
          </Heading>

          <Box xcss={fieldGrowStyles}>
            <Stack space="space.050">
              <Label labelFor="cer-frequency-select">Crawl Frequency</Label>
              <Select
                inputId="cer-frequency-select"
                options={FREQUENCY_OPTIONS}
                value={frequencyOption}
                onChange={(option) => setFrequencyOption(option || FREQUENCY_OPTIONS[0])}
              />
              <HelperMessage>
                Controls how often the background trigger re-scans Confluence and Jira.
              </HelperMessage>
            </Stack>
          </Box>

          <Inline space="space.200" shouldWrap rowSpace="space.150">
            <Box xcss={fieldGrowStyles}>
              <Stack space="space.050">
                <Label labelFor="cer-spaces-input">Confluence Space Keys</Label>
                <Textfield
                  id="cer-spaces-input"
                  placeholder="e.g. ENG, PLATFORM, SEC"
                  value={confluenceSpacesText}
                  onChange={(event) => setConfluenceSpacesText(event?.target?.value ?? '')}
                />
                <HelperMessage>Comma-separated keys. Leave blank to crawl all spaces.</HelperMessage>
              </Stack>
            </Box>

            <Box xcss={fieldGrowStyles}>
              <Stack space="space.050">
                <Label labelFor="cer-projects-input">Jira Project Keys</Label>
                <Textfield
                  id="cer-projects-input"
                  placeholder="e.g. ENG, OPS, SEC"
                  value={jiraProjectsText}
                  onChange={(event) => setJiraProjectsText(event?.target?.value ?? '')}
                />
                <HelperMessage>Comma-separated keys. Leave blank to crawl all projects.</HelperMessage>
              </Stack>
            </Box>
          </Inline>
        </Stack>
      </Box>

      {/* Broad Categories Manager */}
      <Box xcss={panelStyles}>
        <Stack space="space.200">
          <Heading as="h2" size="small">
            Broad categories &amp; keywords
          </Heading>

          <Stack space="space.150">
            {categories.map((cat) => (
              <Box key={`cfg-cat-${cat.id}`} xcss={categoryRowStyles}>
                <Stack space="space.100">
                  <Inline spread="space-between" alignBlock="center">
                    <Text weight="semibold">{cat.name}</Text>
                    <Button
                      appearance="danger"
                      spacing="compact"
                      onClick={() => handleRemoveCategory(cat.id)}
                      isDisabled={categories.length <= 1 || isSaving}
                    >
                      Remove
                    </Button>
                  </Inline>

                  <Stack space="space.050">
                    <Label labelFor={`cer-kw-${cat.id}`}>Keywords (comma-separated)</Label>
                    <Textfield
                      id={`cer-kw-${cat.id}`}
                      value={cat.keywordsText}
                      placeholder="keyword one, keyword two"
                      onChange={(event) =>
                        handleKeywordsChange(cat.id, event?.target?.value ?? '')
                      }
                    />
                  </Stack>
                </Stack>
              </Box>
            ))}
          </Stack>

          {/* Add Category Form */}
          <Box xcss={categoryRowStyles}>
            <Stack space="space.150">
              <Heading as="h3" size="xsmall">
                Add category
              </Heading>

              <Inline space="space.150" alignBlock="end" shouldWrap rowSpace="space.150">
                <Box xcss={fieldGrowStyles}>
                  <Stack space="space.050">
                    <Label labelFor="cer-new-cat-name">Category Name</Label>
                    <Textfield
                      id="cer-new-cat-name"
                      placeholder="e.g. Data & AI"
                      value={newCategoryName}
                      onChange={(event) => setNewCategoryName(event?.target?.value ?? '')}
                    />
                  </Stack>
                </Box>

                <Box xcss={fieldGrowStyles}>
                  <Stack space="space.050">
                    <Label labelFor="cer-new-cat-kw">Keywords (comma-separated)</Label>
                    <Textfield
                      id="cer-new-cat-kw"
                      placeholder="e.g. analytics, warehouse, dbt, ml"
                      value={newCategoryKeywords}
                      onChange={(event) => setNewCategoryKeywords(event?.target?.value ?? '')}
                    />
                  </Stack>
                </Box>

                <Button
                  appearance="default"
                  iconBefore="add"
                  onClick={handleAddCategory}
                  isDisabled={isSaving}
                >
                  Add Category
                </Button>
              </Inline>

              {addError && (
                <SectionMessage appearance="warning" title="Cannot add category">
                  <Text>{addError}</Text>
                </SectionMessage>
              )}
            </Stack>
          </Box>

          <Inline alignInline="end">
            <LoadingButton
              appearance="primary"
              isLoading={isSaving}
              onClick={handleSaveAndReindex}
            >
              Save &amp; Re-Index
            </LoadingButton>
          </Inline>
        </Stack>
      </Box>
    </Stack>
  );
};
