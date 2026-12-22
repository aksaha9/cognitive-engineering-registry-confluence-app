# Cognitive Engineering Registry — Repository Engineering Rules

## Scenario & Architecture

This repository contains **Cognitive Engineering Registry**, an Atlassian Forge Cloud app built for Codegeist 2026 using UI Kit (`@forge/react`), Confluence and Jira integrations, and Rovo Agents.
Keep solutions simple, maintainable, and production-grade.

## Mandatory MCP Tool Usage

Before editing `manifest.yml`, adding/changing scopes, modifying backend API calls, or writing UI Kit code:

1. **Query `forge-mcp` first**:
   - `forge-app-manifest-guide` for manifest top-level sections, wiring, and key naming/length rules.
   - `list-forge-modules` to confirm exact module keys before adding or changing modules.
   - `get-api-required-scopes` for every Atlassian REST API endpoint and HTTP method to verify exact OAuth scopes.
   - `forge-ui-kit-developer-guide`, `get-ui-kit-component-reference`, and `atlassian-design-tokens` before writing UI Kit components or design tokens.
2. **Query `ads-mcp` before UI design or layout changes**:
   - Use `ads_plan` and `ads_get_guidelines` to follow Atlassian Design System spacing, layout primitives, messaging, and empty-state patterns.

## Runtime & AI Rules

- **Node 24 Runtime**: `manifest.yml` must use `app.runtime.name: nodejs24.x` (matching `.nvmrc` = `24`).
- **Rovo-Only AI**: All AI capabilities must use Forge `rovo:agent` and `action` modules only.
  - Do **NOT** add the Forge `llm` module or `@forge/llm`.
  - Do **NOT** call external/third-party LLM APIs or add external egress for AI.
  - Keep `rovo:agent` `name` under 30 characters.
  - Store agent system prompts in external resource files (for example `resource:agent-prompts;agent-prompt.md` pointing to `prompts/agent-prompt.md`).

## Security & Minimal Scopes

- Apply least privilege: only declare scopes in `manifest.yml` that are verified via `forge-mcp` (`get-api-required-scopes`) or explicitly required by Forge platform services (such as `storage:app` for Forge Storage/KVS).
- Prefer `.asUser()` when making product REST API calls from resolvers so Atlassian enforces the calling user's authorization.
- If `.asApp()` is used inside a user-triggered flow, perform explicit permission checks using the appropriate product permission REST API.
- Avoid unnecessary external egress permissions (`permissions.external`).

## Manifest Identity & Verification

- **Do NOT modify `app.id`** in `manifest.yml`.
- Keep all module keys unique across the entire manifest and keep `resources[].key` at 23 characters or fewer.
- Always run `pwd` to confirm you are in the Forge app root before running Forge CLI commands.
- Always run `npm run lint` and `forge lint` after any code or `manifest.yml` change, and fix all errors and warnings until `forge lint` passes cleanly with zero issues.
- Do **NOT** run `forge deploy` or `forge install` unless the user explicitly authorizes it.

## Code Style & UI Kit Rules

- Write vanilla, idiomatic JavaScript (ES modules) with clear, verbose comments suited for intermediate JavaScript developers who are newer to Forge.
- Use **only** UI Kit components exported from `@forge/react` (no raw HTML tags like `<div>`, `<span>`, `<strong>`, and no `@forge/ui` imports).
- Never use `<Table>` — always use `DynamicTable`.
- Apply `xcss` only to `Box` and `Pressable`, using valid ADS design tokens (`space.*`, `elevation.surface*`, `color.border`, `border.width`, `radius.*`). Do not use deprecated `border.radius` or raw hex colors.
- Do not repeat the module title as a heading inside chrome-titled modules such as `confluence:contentBylineItem`.
- Always check `package.json` and install dependencies with the repo's package manager whenever adding or updating packages.
