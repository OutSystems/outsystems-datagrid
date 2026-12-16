# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

OutSystems Data Grid wraps Wijmo FlexGrid v5.20262.60 to deliver enterprise-grade spreadsheet functionality in OutSystems Reactive Web applications. The repository contains TypeScript (browser-side grid wrapper) and a .NET extension (server-side data preparation).

## Foundation Documents

- [ARCHITECTURE.md](./ARCHITECTURE.md) -- five architectural tenets (T1-T5), component boundary descriptions, external integrations table, and build process overview
- [CONTRIBUTING.md](./.github/CONTRIBUTING.md) -- branch naming (`ROU-12345`), PR title/label requirements, code standards (naming conventions, member ordering, Prettier config), build/test command table, and getting help

## Command Quick-Reference

| Command            | Purpose                                    |
| ------------------ | ------------------------------------------ |
| `npm run setup`    | Install dependencies + start dev mode      |
| `npm run build`    | `build:local` + `llms:check` + `schemas:check` + `lowcode:validate` (what CI runs) |
| `npm run build:local` | Production build + lintfix + lint (the previous `build`) |
| `npm run llms:generate` | Regenerate `llms-full.txt` (`llms:check` fails when it is stale) |
| `npm run schemas:generate` | Regenerate `schemas/outsystems-data-grid.api.json` and `.config.schema.json` from the source (`schemas:check` fails when stale) |
| `npm run lowcode:export` | Read the low-code source (blocks, actions, sample screens) from the OutSystemsDataGrid module open in Service Studio: `-- --out .lowcode-source --sample OutSystemsDataGridSample` (see `scripts/export-lowcode-source.js`) |
| `npm run lowcode:generate` | Regenerate `schemas/outsystems-data-grid.lowcode.json` from an export: `-- --source .lowcode-source` |
| `npm run lowcode:validate` | Offline check of the low-code file against `outsystems-data-grid.api.json` (run by `build`) |
| `npm run dev`      | Dev server (browser-sync, port 3000)       |
| `npm run lint`     | ESLint check                               |
| `npm run lintfix`  | ESLint auto-fix                            |
| `npm run prettier` | Format JS/TS/CSS                           |
| `npm run docs`     | Generate TypeDoc documentation             |

For .NET extension work, open `extension/DataGridUtils/Source/NET/DataGridUtils.sln` in Visual Studio (targets .NET Framework 4.7.2). Run console tests from `extension/tests/DataGridUtils.Tests.csproj`.

See [CONTRIBUTING.md](./.github/CONTRIBUTING.md) for CI expectations (`npm run build` must pass before PR).

## Repository Structure

- `src/OSFramework/DataGrid/` -- provider-agnostic interfaces and base classes
- `src/Providers/DataGrid/Wijmo/` -- Wijmo FlexGrid implementation of framework contracts
- `src/OutSystems/GridAPI/` -- public JavaScript API consumed by OutSystems apps
- `src/@types/wijmo-5.20262.60/` -- vendored Wijmo type definitions
- `extension/DataGridUtils/Source/NET/` -- .NET extension implementation
- `extension/DataGridUtils/Templates/NET/` -- auto-generated Integration Studio stubs
- `extension/tests/` -- .NET console test project
- `gulp/Tasks/` -- Gulp build tasks (TS transpile, versioning); `gulpfile.js` adds the browser-sync dev server
- `docs/adr/` -- Architecture Decision Records
- `scripts/` -- generators for `llms-full.txt` and `schemas/` (run by `npm run build`), and the Service Studio exporter and generator for the low-code file
- `schemas/` -- generated API metadata, config JSON Schema and the low-code surface (`outsystems-data-grid.lowcode.json`: public blocks, parameters, placeholders, client and server actions, structures, enums, sample usage)
- `llms.txt`, `llms-full.txt` -- agent index (hand-written) and the full-text bundle generated from it plus this file, ARCHITECTURE.md, CONTEXT.md, CONTRIBUTING.md and `guides/using-outsystems-data-grid.md`
- `guides/using-outsystems-data-grid.md` -- how to use and extend the Data Grid (low-code first), also loaded as the `using-outsystems-data-grid` skill
- `.claude/skills/` -- `using-outsystems-data-grid` (points to the guide above) and `upgrade-wijmo-version` (maintainer runbook)

See [ARCHITECTURE.md](./ARCHITECTURE.md) for component boundary details and the three-layer namespace design (OSFramework / OutSystems / Providers).

## .NET Extension Context

The DataGridUtils extension converts OutSystems entities/structures to JSON with embedded metadata. Key files under `extension/DataGridUtils/Source/NET/`:

- `Interface.cs` -- public API (`IssDataGridUtils.MssConvertData2JSON`)
- `DataGridUtils.cs` -- bundles data + metadata into `{"data": ..., "metadata": ...}`
- `ObtainMetadata.cs` -- reflection-based schema extraction
- `temp_ardoJSON.cs` -- forked JSON serializer with smart ISO 8601 date handling

**OutSystems field prefix conventions** (stripped in JSON output):
- `ss` -- simple field, `ssEN` -- entity, `ssST` -- structure
- `Byte[]` fields are excluded from both data and metadata
- DateTime: `1900-01-01 00:00:00` maps to empty string, `1900-01-01` with a time to `HH:mm:ss`, date-only to `yyyy-MM-dd`, full to UTC ISO 8601

Tests live in `extension/tests/` (`DataGridUtils.Tests.csproj`, `ConvertData2JSONTests.cs`): a standalone console runner with mock OutSystems types that exits with code 1 on any failure. The project references the compiled DLLs in `Source/NET/Bin/`, so rebuild the extension into `Bin/` before running it. See `.cursor/rules/project-context.mdc` for the mock types and runner pattern.

## Troubleshooting Log Rules

The built-in troubleshooting log is described in ADR-0011 (`src/OSFramework/DataGrid/Logging/`, wrapper `OutSystems.GridAPI.Log`). When adding to the code:

- Each new public `GridAPI` function must call `apiCall` with its own name.
- Each new `throw` must log an error first, then `throw new Error(...)`. Use the same name as the function's `apiCall`.
- Keep messages short and never put application data in them (privacy limits are in ADR-0011).

## Wijmo Provider Context

When modifying provider layer code (`src/Providers/DataGrid/Wijmo/`), consult Wijmo FlexGrid docs at https://developer.mescius.com/wijmo/api/classes/Wijmo_Grid.Flexgrid.html. Key Wijmo capabilities used:

- Virtual rendering (row/column virtualization for large datasets)
- Multi-panel architecture (data cells, column headers, row headers, footers)
- `itemsSource`/`collectionView` for data binding with editing support
- Selection API (`selection`, `selectedItems`, `selectedRows`)
- Editing lifecycle (`startEditing`, `finishEditing`, `itemValidator`)
- Clipboard events (`getClipString`, `copied`, `pasted`)

## Security Boundaries

Input sanitization occurs at two distinct points -- see [ARCHITECTURE.md](./ARCHITECTURE.md) tenet T5 for rationale:

1. **Data entry** -- HTML escaping via `OSFramework.DataGrid.Helper.Sanitize`
2. **Data exit** -- CSV injection prevention via `Providers.DataGrid.Wijmo.Features.CellDataSanitizer`

Runtime toggles: `OutSystems.GridAPI.Security.EnableCellDataSanitizer(gridID)` / `DisableCellDataSanitizer(gridID)`

## Do Not Modify

- `extension/DataGridUtils/Templates/NET/` -- auto-generated by Integration Studio
- `src/@types/wijmo-5.20262.60/` -- vendored Wijmo type definitions
- `llms-full.txt`, `schemas/*.json` -- generated; run `npm run llms:generate` / `npm run schemas:generate` instead, also after editing CLAUDE.md, ARCHITECTURE.md or CONTRIBUTING.md (and after a Wijmo upgrade)
- `schemas/outsystems-data-grid.lowcode.json` -- generated from the OutSystemsDataGrid module in Service Studio, not from `src/`. When a block, parameter, placeholder or client/server action changes in the module, re-export and regenerate it (`lowcode:export`, `lowcode:generate`). Only public elements are documented. The exported source (`.lowcode-source/`) and the OML files are not committed.
- Agent guidance is low-code first: blocks, parameters, placeholders and actions before `OutSystems.GridAPI.*`, which is the way to extend behaviour they do not offer. Keep `llms.txt` and `guides/using-outsystems-data-grid.md` in that order.

## ADRs

Architecture Decision Records live in `docs/adr/`:
- ADR-0001: Extension .NET Upgrade
- ADR-0002: Wijmo Upgrade 2026v1
- ADR-0003: Date Serialization Order-of-Operations in UTC Conversion Fix
- ADR-0004: Column-Group Index Collision in ValidationMark Cell Edit Handler Fix
- ADR-0005: Broken ARIA Reference on Column Headers (describedById) Fix
- ADR-0006: Roll Back Incompatible TypeDoc Dependency Bump
- ADR-0007: Wijmo Upgrade 2026v1-Hotfix
- ADR-0008: Shape of the Wijmo Upgrade Automation
- ADR-0009: Wijmo Upgrade 2026v2-MAJOR
- ADR-0010: Translatable Pagination Page-Button Labels
- ADR-0011: Troubleshooting Log
- ADR-0012: Generate Agent Context From Source
- ADR-0013: Remove Lodash Dependency (renumbered from a second ADR-0005)
