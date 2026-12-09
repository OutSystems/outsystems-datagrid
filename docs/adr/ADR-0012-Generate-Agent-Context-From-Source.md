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
-   There are no unit tests in this repository, so a mismatch between documentation and code is caught by nothing today.
-   `package-lock.json` is not committed, so the TypeScript patch version can differ between machines.

## Decision Drivers

-   Agent-facing facts must not be able to drift from the code.
-   The check must run where CI already runs, without a new job.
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

## Decision Outcome

Option 3.

-   `scripts/generate-schemas.js` writes `schemas/outsystems-data-grid.api.json` (exported functions of `OutSystems.GridAPI.*`, enums with values) and `schemas/outsystems-data-grid.config.schema.json` (the JSON input types and the config classes, all keys optional).
-   `scripts/generate-llms-full.js` builds `llms-full.txt` from `llms.txt`, the consumer skill and the repository documents.
-   `npm run build` now runs `build:local` (the previous build, unchanged), then `llms:check` and `schemas:check`.
-   Outputs contain no version and no date. They normalise line endings and use sorted keys.
-   A consumer skill, `using-outsystems-data-grid`, carries the judgement that cannot be generated (lifecycle, common mistakes), with an `effectiveness.yml` to measure it.

## Consequences

-   Changing a public signature, a config type, an enum, the skill or one of the bundled documents makes `npm run build` fail until `npm run llms:generate` / `npm run schemas:generate` is run and the result committed. This is documented in `CONTRIBUTING.md`.
-   A Wijmo upgrade changes `CLAUDE.md` and `ARCHITECTURE.md` (the build string), so it also needs a regeneration; the upgrade skill should mention it.
-   The schemas cannot say which keys are required or which values a plain string accepts, because the source does not encode it.
-   A different TypeScript patch version could print a type differently and fail `schemas:check` on another machine. If it happens, pin TypeScript exactly or loosen the type printing.
-   The skill's effect on agent answers is unmeasured until its `effectiveness.yml` has been run.

## Links

-   ADR-0008: Shape of the Wijmo Upgrade Automation (the upgrade skill the build change touches)
