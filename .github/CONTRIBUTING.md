# Contributing to OutSystems Data Grid

This repository contains TypeScript code that wraps Wijmo FlexGrid for OutSystems Reactive Web applications, along with a .NET extension for server-side data preparation.

## Development Setup

### Prerequisites

- Node.js 24 or higher (see `engines` in `package.json`)
- Visual Studio Code (recommended) with extensions listed in `.vscode/extensions.json`
- For .NET extension work: Visual Studio with .NET Framework 4.7.2

### Initial Setup

```bash
npm run setup
```

This installs dependencies and starts development mode with browser-sync on port 3000.

## Development Workflow

### Branch Naming

Create branches from `dev` using the JIRA ticket identifier:

```bash
git checkout dev && git pull
git checkout -b ROU-12345
```

Branch names follow the pattern `<JIRA-ID>` (e.g., `ROU-12345`, `RGRIDT-1051`).

### Commit Format

Include the JIRA ticket ID and a brief description:

```
ROU-12345: Add new feature for data export
```

### PR Title

Must match the regex `^([A-Z][A-Z0-9]*-\d+(:)?\s\w)` -- for example, `ROU-12345: Add CSV export support`. Release and merge branches are exempt from this check.

### PR Labels

At least one required: `feature`, `bug`, `bugfix`, `dependencies`, `dependency`, `chore`.

Must NOT have the `do not merge` label.

### PR Description

Use the template (`.github/pull_request_template.md`) which asks for:

- Link to a sample page demonstrating the change
- What was happening (issue description)
- What was done (solution description)
- Test steps and screenshots (animated GIFs preferred)
- Checklist confirmation (local testing, documentation, ESLint clean)

### Approval

Requires approval from a UI Components team member. Code ownership is defined in `.github/CODEOWNERS` (`@OutSystems/rd-ui-components`).

### CI Checks

PRs targeting `dev` trigger an automated build (`npm install` then `npm run build`). PR title and label validations also run automatically.

## Building and Testing

| Command            | Description                                    |
| ------------------ | ---------------------------------------------- |
| `npm run setup`    | Install dependencies and start dev mode        |
| `npm run build`    | `build:local`, then `llms:check`, `schemas:check` and `lowcode:validate` (what CI runs) |
| `npm run build:local` | Production build + lintfix + lint (the previous `build`) |
| `npm run llms:generate` | Regenerate `llms-full.txt` |
| `npm run schemas:generate` | Regenerate `schemas/*.json` |
| `npm run lowcode:export` | Export the low-code source from Service Studio (`-- --out .lowcode-source --sample OutSystemsDataGridSample`) |
| `npm run lowcode:generate` | Regenerate `schemas/outsystems-data-grid.lowcode.json` (`-- --source .lowcode-source`) |
| `npm run lowcode:validate` | Offline check of the low-code file against the API file |
| `npm run dev`      | Start dev server (browser-sync, port 3000)     |
| `npm run lint`     | Check TypeScript code style (ESLint)           |
| `npm run lintfix`  | Auto-fix ESLint issues                         |
| `npm run prettier` | Format all JS/TS/CSS files                     |
| `npm run docs`     | Generate TypeDoc documentation                 |

Do not bump `typedoc`, `typedoc-plugin-merge-modules` and `typedoc-umlclass` independently: they must stay compatible with each other (ADR-0006).

`npm run build` must pass without errors or warnings before submitting a PR. `llms-full.txt` and `schemas/` are generated from the source and the docs: if `llms:check` or `schemas:check` fails, run `npm run llms:generate` or `npm run schemas:generate` and commit the result. Run those after changing a public API signature, a config type, an enum, `guides/using-outsystems-data-grid.md`, `llms.txt`, or the documents listed in `scripts/generate-llms-full.js`.

`schemas/outsystems-data-grid.lowcode.json` is different: it describes the public blocks, parameters, placeholders and client/server actions of the OutSystemsDataGrid module, which only Service Studio can read. `npm run build` (and so CI) validates it offline against `outsystems-data-grid.api.json` with `lowcode:validate`, so renaming or removing a public JavaScript API function that its `jsApi` entries point at fails the build, but nothing can regenerate it without Service Studio. After changing a public block, parameter, placeholder or action in the module, export and regenerate it and commit only the generated file. The export needs Service Studio open with the module (and the sample) loaded and its MCP Server enabled; `lowcode:export` asks for an access approval unless `SERVICESTUDIO_MCP_TOKEN` holds a session token, writes only to a new or empty folder (delete `.lowcode-source` first), and fails when it could not read every element. It writes `export.json` last, only when the export is complete, and the generator refuses a folder without it or with a sample screen missing. Do not commit OML files or the exported folder.

`scripts/export-lowcode-source.js` and `scripts/generate-lowcode.js` are shared with the [OutSystems Charts](https://github.com/OutSystems/outsystems-charts) and [OutSystems Maps](https://github.com/OutSystems/outsystems-maps) repositories: only the "Product settings" block at the top of each differs. When you change the code below it, make the same change there.

### .NET Extension

For changes to the DataGridUtils extension (`extension/DataGridUtils/Source/NET/`):

1. Open `extension/DataGridUtils/Source/NET/DataGridUtils.sln` in Visual Studio
2. Build targeting .NET Framework 4.7.2
3. Run console tests in `extension/tests/DataGridUtils.Tests.csproj`

Do not modify files under `extension/DataGridUtils/Templates/NET/` -- those are auto-generated by Integration Studio.

### Test Automation

Browser-based integration tests live in a separate private repository (WebDriverIO + Cucumber).

## Code Standards

### TypeScript

Enforced by `.eslintrc.json` and `.prettierrc.json`. Run `npm run lintfix` before committing.

**Naming conventions** (enforced by `@typescript-eslint/naming-convention`):

| Selector              | Format              | Underscore        |
| --------------------- | ------------------- | ----------------- |
| Exported functions    | `StrictPascalCase`  | --                |
| Classes               | `StrictPascalCase`  | --                |
| Interfaces            | `IStrictPascalCase` | prefix with `I`   |
| Private properties    | `_strictCamelCase`  | leading required  |
| Public/protected props| `strictCamelCase`   | leading forbidden |
| Private methods       | `_strictCamelCase`  | leading required  |
| Public/protected methods | `strictCamelCase` | leading forbidden |

**Member ordering** (enforced by `@typescript-eslint/member-ordering`):

Classes: signature, private fields, protected fields, public fields, constructor, private methods, protected methods, public methods, abstract methods -- alphabetically within each group.

**Formatting** (Prettier): tabs (width 4), single quotes, semicolons required, 120-char line width, ES5 trailing commas.

**Documentation:** Use JSDoc comments on all public APIs. The "Document This" VS Code extension generates stubs when you type `/**` above a function.

### General Guidelines

- Keep changes scoped to the relevant JIRA ticket
- Do not modify vendored Wijmo type definitions in `src/@types/`
- Do not expose sensitive information (server URLs, credentials)

## Getting Help

- **Forge Discussions:** [Component support page](https://www.outsystems.com/forge/component-discussions/9764/Data+Grid+Reactive)
- **Internal Slack:** `#rd-uicomponents-contributors` (OutSystems employees)
- **Trusted Committers:** Available on Slack business days 2PM-3PM PT
- **Support Email:** [rd.uicomponents.team@outsystems.com](mailto:rd.uicomponents.team@outsystems.com)

## Useful Resources

- [Living Documentation](https://outsystemsui.outsystems.com/OutSystemsDataGridSample/)
- [Forge Component - O11](https://www.outsystems.com/forge/component-overview/9764/outsystems-data-grid-o11)
- [Forge Component - ODC](https://www.outsystems.com/forge/component-overview/15929/outsystems-data-grid-odc)
- [Sample Application](https://www.outsystems.com/forge/component-overview/9765/data-grid-sample-reactive)
- [Tutorial: Data Grid in less than 4 minutes](https://www.youtube.com/watch?v=OFXOPrkRlrI)

## License

This repository belongs to OutSystems. All rights reserved. See [LICENSE](../LICENSE) for details.
