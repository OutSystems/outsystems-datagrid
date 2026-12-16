# ADR-0012: Generate agent context from the source and enforce it in the build

## Status

Proposed

## Context

AI coding assistants working on or with the Data Grid have little to go on beyond `CLAUDE.md`, `ARCHITECTURE.md` and `CONTEXT.md`. The public API is large (120 functions in 23 `OutSystems.GridAPI` namespaces) and string-based: grid, column and filter configs are JSON strings, and most calls answer with a JSON string. What a consumer may pass, and what comes back, can only be found by reading the code:

-   The JSON accepted by `CreateGrid`, by `CreateColumn` and by its editor config is typed in `OSFramework.DataGrid.Types`. The config classes in `Configuration/` name some fields differently (the Dropdown key `datamap` becomes `dropdownOptions`).
-   Most feature calls return `{ isSuccess, message, code, value? }` and do not throw, while `GridManager.CreateGrid` and `GetGridById` throw.
-   `ColumnType` lists 15 values, but the factory builds 11; the others throw.
-   The deprecated `GridAPI.*` namespaces only forward to `OutSystems.GridAPI.*`.

Hand-written descriptions of this go stale. Constraints:

-   The repository is public, so files here are readable by outside tools and people.
-   CI runs `npm run build`. The release task (`gulp updateVersion`) bumps the version in a `[skip ci]` commit and regenerates nothing, so generated files must not contain the version.
-   The only tests in this repository are the .NET console tests in `extension/tests/`, which cover the `DataGridUtils` extension. Nothing tests the TypeScript API, so before this decision nothing caught a mismatch between its documentation and its code.
-   `package-lock.json` is not committed, so the TypeScript patch version can differ between machines.

The JavaScript API is only half of the surface. An OutSystems app uses the Data Grid mainly through the low-code elements of the OutSystemsDataGrid module: the Grid and column blocks with their parameters, placeholders and events, the public client actions, and the `ArrangeData` server action. Agents that only see the JavaScript API write JavaScript nodes for things a block parameter or client action already does. These elements live only in the module, not in `src/`: only Service Studio can read them (its MCP server exposes read tools), CI cannot.

## Decision Drivers

-   Agent-facing facts must not be able to drift from the code.
-   The check must run where CI already runs, without a new job: CI already runs `npm run build`, so a check added to the build runs the same way in CI and locally, and the workflow needs no change to review or maintain.
-   Output must be identical across machines and operating systems.
-   The hand-written part must stay small and reviewable.

## Considered Options

-   **Option 1: Hand-written skill and `llms.txt` only**
    -   Pros: no tooling.
    -   Cons: drifts silently; nothing tells a contributor to update it.
-   **Option 2: Hand-written schemas**
    -   Pros: can state required keys and allowed values.
    -   Cons: duplicates 120 signatures and 27 config types by hand; the same drift problem.
-   **Option 3: Generate from the source, commit the output, fail the build when it is stale (chosen)**
    -   Pros: the TypeScript compiler API reads the real signatures, enums and JSDoc; `npm run build` already runs in CI, so a stale file fails the PR; reviewers see the change in the diff.
    -   Cons: a contributor who changes a public signature must run a generate command; generated files add review noise; output depends on the TypeScript printer.
-   **Option 4: Generate in CI only and publish as an artifact**
    -   Pros: nothing to commit.
    -   Cons: not visible to someone who clones the repository; agents reading the repository see nothing.
-   **Option 5: TypeDoc output**
    -   Pros: already a dependency.
    -   Cons: HTML-oriented, large, not shaped for a small agent context; `docs/*` is gitignored.

For the low-code surface:

-   **Option 6: Parse the module's OML files**
    -   Pros: CI could regenerate the file.
    -   Cons: OML is a proprietary binary format with no supported reader outside Service Studio; the files are several MB each and would have to be committed (none is in the repository today).
-   **Option 7: Export from Service Studio, generate, commit the generated file, validate it offline (chosen)**
    -   Pros: reads the real model (types, defaults, placeholders, the JavaScript each action calls) through the supported read tools; the committed file is reviewable; the offline check catches a file that no longer matches the API file.
    -   Cons: only someone with the module open in Service Studio can regenerate it; CI cannot tell when the module changed.

## Decision Outcome

Option 3.

-   `scripts/generate-schemas.js` writes `schemas/outsystems-data-grid.api.json` (exported functions of `OutSystems.GridAPI.*`, enums with values) and `schemas/outsystems-data-grid.config.schema.json` (the JSON input types and the config classes, all keys optional).
-   `scripts/generate-llms-full.js` builds `llms-full.txt` from `llms.txt`, `guides/using-outsystems-data-grid.md` and the repository documents.
-   `npm run build` now runs `build:local` (the previous build, unchanged), then `llms:check`, `schemas:check` and `lowcode:validate` (see Option 7).
-   Outputs contain no version and no date. They normalise line endings and use sorted keys.
-   A hand-written guide, `guides/using-outsystems-data-grid.md`, carries the judgement that cannot be generated (lifecycle, common mistakes). It is plain library documentation, linked from `llms.txt` and bundled in `llms-full.txt`, so any tool or reader can use it; the `using-outsystems-data-grid` skill only points to it, so Claude Code still loads it for contributors.

Option 7, for the low-code surface:

-   `scripts/export-lowcode-source.js` reads the module and the sample module through the Service Studio MCP server (read tools only; Service Studio asks the user to approve access) into a folder that is not committed. `scripts/generate-lowcode.js` turns it into `schemas/outsystems-data-grid.lowcode.json`: every public block (parameters with types, defaults and mandatory flags, placeholders, events), client action (with the `OutSystems.GridAPI` function it calls), server action, structure and enum, plus usage examples from the sample module.
-   Only public elements are documented. Elements that are not public are left out even when the sample uses them.
-   Type names come from the module's own Model API code: structure attributes from the structures export, and parameter types from the code of each block and action. A type key that resolves to two different names fails the run. Keys the Model API cannot name are mapped by hand in the generator (`TYPE_OVERRIDES`), with their evidence repeated in the file's `typeNotes`: today `Object` (printed as NOT_IMPLEMENTED) and `List<NumberAggregateConditionalFormat>`.
-   Wrong event descriptions in the module are corrected in the generated file through an override list in the generator, removed once the module is fixed.
-   A partial export is never used: the exporter writes only to a new or empty folder and fails when it could not read an element (other than an action of another module), and writes `export.json` last, only when every element was read, with the sample flows it read. The generator refuses a folder without `export.json`, one that lacks the code of a public block or action, and one that lacks a sample screen or block of those flows.
-   As for the other generators, generation fails if an internal tool host appears in the output; `lowcode:validate` checks it too, because module descriptions and sample texts are free text.
-   The two scripts are shared with the OutSystems Charts and Maps repositories: only a "Product settings" block at the top of each differs.
-   `npm run lowcode:validate` checks the file offline: every type resolves to a built-in type or a public structure or enum, every `jsApi` function exists in `outsystems-data-grid.api.json`, and every example uses documented elements and parameters. It needs no Service Studio, so `npm run build` runs it, and with it CI, without a new job.
-   The guide and `llms.txt` are low-code first: blocks, parameters, optional configs, additional blocks and client actions before the JavaScript API, which is presented as the way to extend what they do not offer.
-   OML files and the exported folder are not committed.

## Consequences

-   Changing a public signature, a config type, an enum, the guide or one of the bundled documents makes `npm run build` fail until `npm run llms:generate` / `npm run schemas:generate` is run and the result committed. This is documented in `CONTRIBUTING.md`.
-   A Wijmo upgrade changes `CLAUDE.md` and `ARCHITECTURE.md` (the build string), so it also needs a regeneration; the upgrade skill should mention it.
-   The schemas cannot say which keys are required or which values a plain string accepts, because the source does not encode it.
-   A different TypeScript patch version could print a type differently and fail `schemas:check` on another machine. If it happens, pin TypeScript exactly or loosen the type printing.
-   The guide's effect on agent answers is not measured.
-   The low-code file is only as current as the last export. After changing a public block, parameter, placeholder or action in the module, export and regenerate it; nothing fails when this is forgotten, except `lowcode:validate` when the change breaks a reference.
-   Exporting is slow (the MCP server answers in about 30 s per element; the module and the sample take tens of minutes) and needs Service Studio and an approval.
-   The file records the module version it was read from (`module.moduleVersion`), which can lag the library version in `package.json` (the module is bumped at release).
-   CI does not run the export: only `lowcode:validate` runs in the build, so renaming or removing a public `OutSystems.GridAPI` function that a `jsApi` entry points at fails the build, but a change in the module is only seen after the next export.
-   A change to the shared scripts has to be copied to the Charts and Maps repositories.
-   Exports made before `export.json` existed are refused: export again before regenerating.
-   The low-code file is large (about 250 KB). It is meant to be looked up, not loaded whole.

## Links

-   ADR-0008: Shape of the Wijmo Upgrade Automation (the upgrade skill the build change touches)
-   `scripts/export-lowcode-source.js`, `scripts/generate-lowcode.js`
-   Sample module: https://outsystemsui.outsystems.com/OutSystemsDataGridSample/

## Date

2026-12-09 (low-code surface added 2026-12-10; guide moved to `guides/`, `lowcode:validate` added to the build and `export.json` added 2026-12-15)
