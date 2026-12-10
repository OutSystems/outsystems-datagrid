---
name: using-outsystems-data-grid
description: >-
  Explains how to use and extend the OutSystems Data Grid. Low-code first: the
  Grid and column blocks, their parameters, placeholders and events, the public
  client and server actions (ArrangeData), with the sample module as worked
  examples. Then the JavaScript API (OutSystems.GridAPI), grid and column
  lifecycle, column JSON configs, response and error handling, and where each
  piece lives in src/, for behaviour the low-code elements do not offer. Use
  when asked how to create or configure a grid in an OutSystems app, add
  columns, set or save data, handle grid or column events, filter, sort,
  paginate, export, call the Data Grid from a JavaScript node, or find where to
  add a column type or feature.
---

# Using OutSystems Data Grid

OutSystems Data Grid is a TypeScript library that wraps the Wijmo FlexGrid
behind a string-based public API (`OutSystems.GridAPI`) for OutSystems Reactive
Web apps. It compiles to one AMD module, `dist/GridFramework.js`. A .NET
extension (`extension/DataGridUtils`) converts OutSystems records to the JSON the
grid consumes. The Wijmo build is pinned in `package.json`; read it there.

## When to Use

- Building or changing a grid in an OutSystems app: which block, parameter, placeholder, event or action to use.
- Calling or explaining `OutSystems.GridAPI.*` (create a grid, columns, data, events) for behaviour the low-code elements do not offer.
- Writing the JSON passed to `CreateGrid` or `CreateColumn`.
- Finding the file that implements a public call.
- Adding a column type or a grid feature.

## When NOT to Use

- Upgrading Wijmo: use the `upgrade-wijmo-version` skill.
- Wijmo FlexGrid internals: see the Wijmo API reference.
- The OutSystems-side widget or module wiring (Service Studio): not in this repo.

## Low-code first

In an OutSystems app, build the grid with the library's own blocks, parameters,
placeholders and actions. Use the JavaScript API only for behaviour they do not
offer (next section). `schemas/outsystems-data-grid.lowcode.json` lists every
**public** block, parameter, placeholder, event, client action, server action,
structure and enum with types, defaults, mandatory flags and descriptions, plus
usage examples from the sample module. Look an element up there before using it;
do not rely on names from memory. Elements that are not in that file are not part
of the documented surface: do not use them.

### Order of preference

1. **Parameters** of the `Grid` block and of the column blocks.
2. **Optional configs**: the `OptionalConfigs` structure of the Grid, and on a column block `ColumnOptionalConfigs` plus the structure of its type (`TextOptionalConfigs`, `NumberOptionalConfigs`, ...). They are passed as structure literals, for example `{ AllowColumnEdit: True }`.
3. **Additional blocks** dropped into a placeholder: columns, `ContextMenu` and its items, `SearchData`, and the event blocks.
4. **Client actions** for what has to be read or changed at runtime.
5. **JavaScript API** (`OutSystems.GridAPI.*` in a JavaScript node) only when 1 to 4 cannot do it.

### Building a grid

1. **Data.** A Data Action fetches the records and calls the server action `ArrangeData`; its `Data` input is the record list passed with `ToObject(...)` (in the samples, `ToObject(GetEmployees.List)`), and its output `DataJSON` is the JSON the grid consumes. The `Grid` block takes that in `Data` (mandatory) and the Data Action's `IsDataFetched` in `IsDataFetched` (mandatory). `GridHeight` (400), `HasGroupPanel` (True), `RowHeader` (row number) and `ServerSidePagination` (False) are optional, with the defaults shown.
2. **Columns.** Drop column blocks into `Grid.GridColumnsPlaceholder`: Action, Calculated, Checkbox, Currency, Date, DateTime, Dropdown, Group, Image, Number, Text. `Binding` is `"{EntityName}.[FieldName]"` as a text expression (sample: `"Sample_Product.Name"`) and `Header` the title. The grid can generate columns by itself; define them to control header, type and behaviour (sample `WhyColumns`). `GroupColumn` nests columns in its `GroupedColumns` placeholder.
3. **Per-column behaviour** goes in `ColumnOptionalConfigs` and the type's optional configs, and `Mandatory` takes `{ IsMandatory: True, ErrorMessage: "..." }`.
4. **Context menu.** Put a `ContextMenu` block in `Grid.ContextMenuPlaceholder` and the `MenuItem_*` blocks in `ContextMenu.MenuItems`. `MenuItem_Export` and `MenuItem_CustomOption` hold nested items in `SubMenuItems`. A custom option takes `Label`, `MenuItemOptionalConfigs` (for example `{ Enabled: <expression> }`) and raises `ClickEvent`.
5. **Events.** The `Grid` raises `OnInitialize`: use it before calling any client action that targets the grid. Column blocks raise `OnCellValueChange` and `OnColumnReorder`, and `ClickEvent` on Action and Image columns. `ContextMenu` raises `OnBeforeOpen` and `OnMenuToggle`. The blocks `OnCellClick`, `OnFiltersChange`, `OnSortChange` and `OnColumnPickerChange` go on the screen with `GridWidgetId` set to the grid instance's `Id` (sample: `Grid.Id`).
6. **Runtime changes.** Client actions take `GridWidgetId` (the grid instance's `Id`) and, for column actions, `ColumnWidgetId` (the column instance's `Id`). Read the `Success` and `ErrorMessage` outputs where the action has them; the file lists each action's inputs and outputs.
7. **Saving edits.** `GetChangedLines`, then your server action, then `MarkChangesAsSaved` (sample `SaveChanges`).

### Worked examples: the sample module

The `OutSystemsDataGridSample` module is the practical reference: each screen of
its `Sample` flow is one task, built with the elements above and ordinary
OutSystems logic. The file lists
the blocks (with placeholder and arguments), actions and explanations of each
screen under `examples`.

| Screen | Shows |
| --- | --- |
| `SaveChanges` | Edit mode: `GetChangedLines`, save, `MarkChangesAsSaved` (optional `ForceCleanInvalids`) |
| `AddRemoveRows` | `AddNewRows`, `RemoveSelectedRows`, then save |
| `CustomDelete` | A custom context menu option that calls `RemoveSelectedRows` |
| `Validation` | Custom cell validation with `SetValidationStatus` |
| `DependentColumns` | `SetCellData` to set a cell from another cell |
| `DependentDropdowns` | `DropdownColumn` with `DropdownOptionalConfigs: { ParentBinding: ... }` |
| `GroupColumns` | `GroupColumn`, `GroupOptionalConfigs: { IsCollapsed, CollapseTo }` |
| `ColumnFormula` | `CalculatedColumn` |
| `ConditionalFormatting` | `*ConditionalFormatRules` in the type's optional configs, for example `NumberOptionalConfigs: { NumberConditionalFormatRules: ... }` |
| `DynamicContextMenu` | `MenuItem_CustomOption` with `MenuItemOptionalConfigs: { Enabled: ... }` |
| `FreezeColumnsOnInitialize` | `FreezeColumns` right after the grid is created |
| `SearchingData` | Client-side search with `SearchData` |
| `ServerPagination` | `ServerSidePagination`, `UpdateStartingRowHeader`, `SetColumnFilterOptions` |
| `ServerSideSync` | Server-side save: `UpdateAddedRowKey`, `SetValidationStatusByKey`, `UpdateStartingRowHeader` |
| `ShowActiveFilters` | The `OnFiltersChange` block and `ClearFilter` |
| `SaveGridView` | `GetViewLayout` and `SetViewLayout` |
| `EndUserMessages` | The `Loading_Placeholder` and `NoResults_Placeholder` placeholders |
| `CustomHeaderTooltip` | `HeaderTooltip` in `ColumnOptionalConfigs` |
| `WhyColumns` | Why to define columns instead of auto-generating them |
| `API` | A playground that calls many client actions |

## Extending with the JavaScript API

Everything below is the JavaScript API. Reach for it only for behaviour the
blocks, parameters and client actions above do not offer. Every public client
action wraps exactly one function, named in its `jsApi` field in
`schemas/outsystems-data-grid.lowcode.json`: for the same effect from a JavaScript
node, call that function. Using the Wijmo FlexGrid directly, or overriding
library methods, is outside the documented API.

## Core rules

1. **Use `OutSystems.GridAPI.*`.** The `GridAPI.*` namespaces without the
   `OutSystems` prefix only forward to it and log a deprecation warning. Never
   write new code against them.
2. **Inputs are JSON strings.** `CreateGrid(gridID, configs)`,
   `CreateColumn(columnID, type, configs, editorConfig)`, `Filter.ByValue(...,
   values)` and similar call `JSON.parse` on their string arguments.
3. **Two response styles.** Most feature calls (`Rows`, `Filter`, `Sort`,
   `Selection`, `Cells`, ...) return a JSON string
   `{ "isSuccess", "message", "code", "value"? }` built by
   `Auxiliary.CreateApiResponse`; failures carry a code from `ErrorCodes`
   (`GRID-CFG-*`, `GRID-API-*`) and a message, they do not throw. `GridManager`
   calls differ: `CreateGrid` throws when the id is already registered,
   `GetGridById` throws when the grid is missing, `InitializeGrid` and
   `SetGridData` return a boolean.
4. **A call on a grid that is missing or not ready fails with `GRID-CFG-01001`**
   (`CFG_GridNotFound`), not with an exception, in the response-string style.
5. **Layers**: `src/OSFramework` (provider-agnostic contracts, never references
   `Providers`), `src/OutSystems/GridAPI` (public API), `src/Providers/DataGrid/Wijmo`
   (Wijmo implementation). Everything is a TypeScript namespace in one AMD file.
6. **Do not edit** `src/@types/wijmo-*` (vendored) or
   `extension/DataGridUtils/Templates/NET/` (generated by Integration Studio).

## Grid lifecycle

| Step | Call | Notes |
| --- | --- | --- |
| Create | `GridManager.CreateGrid(gridID, configs)` | Registers the grid and makes it the active grid. Throws if the id exists. Keys: see `IGridConfig` and `FlexGridConfig` in `schemas/`. |
| Columns | `ColumnManager.CreateColumn(columnID, type, configs, editorConfig)` | Returns `true` when attached. Columns added before `InitializeGrid` are built by it; a column added once the grid is ready is built asynchronously. The grid is found from the column's DOM element, else the active (latest created) grid. `type` is a `ColumnType` value. |
| Initialize | `GridManager.InitializeGrid(gridID, data)` | Builds the Wijmo grid, then sets data unless `data` is `''` or `'{}'`. |
| New data | `GridManager.SetGridData(gridID, data)` | Same data rules. When `sanitizeInputValues` is on, data is HTML-sanitized first. |
| Read changes | `GridManager.GetChangesInGrid(gridID)` | Returns the response string with the pending edits. |
| After save | `MarkChangesAsSaved`, `MarkChangesAsSavedByKey`, `ClearChanges` | `forceCleanInvalids` also clears validation marks. |
| Tear down | `GridManager.RemoveGrid(gridID)` / `DestroyGrid` | `RemoveGrid` unregisters and disposes. |

Data comes as `{"data": ..., "metadata": ...}` when produced by the server
action built on `DataGridUtils.MssConvertData2JSON`; with metadata the grid can
generate its own columns (`autoGenerateColumns`).

## Column types

`ColumnType` values: `Action`, `Advanced`, `Checkbox`, `Currency`, `Date`,
`DateTime`, `Download`, `Dropdown`, `Group`, `Image`, `Number`, `Calculated`,
`Link`, `Text`, `UpLoad`. `Providers/DataGrid/Wijmo/Columns/Factory.ts`
(`MakeColumn`) builds these: `Action`, `Calculated`, `Checkbox`, `Currency`,
`Date`, `DateTime`, `Dropdown`, `Group`, `Image`, `Number`, `Text`. The other
enum values (`Advanced`, `Download`, `Link`, `UpLoad`) fall to the `default`
branch, which logs an error and throws `There is no factory for this type of
column`.

- `configs` (first JSON) is typed by `IColumnConfigs`: `binding`, `header`,
  `width`, `align`, `visible`, `allowEdit`, `allowSort`, `format`, ... A
  `binding` such as `{Entity}.[Field]` has the braces and brackets stripped.
- `editorConfig` (second JSON) is typed by the per-type `*ColumnExtraConfigs`
  (for example Dropdown takes `datamap`, Number takes `minValue`, `maxValue`,
  `step`, `decimalPlaces`). The config classes in `Configuration/` can name
  fields differently from the JSON keys (the Dropdown `datamap` key becomes
  `dropdownOptions`), so write JSON from the `input-interface` entries in
  `schemas/outsystems-data-grid.config.schema.json`.

## Events

Subscribe with the enum values below; callbacks receive the grid id first.

| Scope | Call | Event names |
| --- | --- | --- |
| Grid | `GridManager.Events.Subscribe(gridID, eventName, callback)` | `Initialized`, `OnCellClick`, `OnColumnPickerChange`, `OnFiltersChange`, `OnSortChange`, `OnDataChange`, `SearchEnded` |
| Column | `ColumnManager.Events.Subscribe(columnID, eventName, callback)` | `ActionClick`, `ImageClick`, `OnCellValueChange`, `OnColumnReorder` |
| Context menu | `ContextMenu.Events.Subscribe(...)` | `Opening`, `Toggle` |

Grid subscriptions made before the grid exists are queued and attached when
`CreateGrid` runs. Column subscriptions are not queued: `Subscribe` throws
`Column with ID ... not found` if the column has not been created.
`Unsubscribe` exists for grid events.

## Feature areas of the API

Namespaces under `OutSystems.GridAPI` (full signatures in
`schemas/outsystems-data-grid.api.json`): `GridManager`, `ColumnManager`, `Rows`,
`Cells`, `Selection`, `Filter`, `Sort`, `Pagination`, `ColumnFreeze`,
`ColumnPicker`, `ConditionalFormat`, `ContextMenu`, `Export`, `Language`,
`Search`, `Security`, `Styling`, `View`, `Log`, plus `GetVersion` and
`GetWijmoFlexGridVersion`.

- Filter values (`ByValue`, `ByCondition`) are JSON strings. `Filter.Search` and `Search.SearchData` are separate calls.
- Security: `Security.EnableCellDataSanitizer(gridID)` / `DisableCellDataSanitizer(gridID)` toggle CSV-injection protection on export and clipboard. HTML escaping on input is the separate `sanitizeInputValues` grid config.
- Logging: `Log.Enable`, `Log.GetLogs`, `Log.Copy` for support cases.

## Where things live

| Concern | Path |
| --- | --- |
| Public API | `src/OutSystems/GridAPI/*.ts` |
| Grid and column contracts | `src/OSFramework/DataGrid/Grid`, `Column`, `Feature` |
| JSON input types | `src/OSFramework/DataGrid/Types/index.ts` |
| Config classes | `src/OSFramework/DataGrid/Configuration/` |
| Enums and error codes | `src/OSFramework/DataGrid/Enum/` |
| Events | `src/OSFramework/DataGrid/Event/` |
| Wijmo grid, columns, features | `src/Providers/DataGrid/Wijmo/{Grid,Columns,Features}` |
| .NET extension | `extension/DataGridUtils/Source/NET/` |

## Adding a column type (touch points seen in the source)

1. Add the value to `Enum/ColumnType.ts`.
2. Add the JSON type to `Types/index.ts` (`I<Name>ColumnExtraConfigs`) and a config class in `Configuration/Column/` if it needs fields.
3. Implement the column in `Providers/DataGrid/Wijmo/Columns/` and add a `case` in `Factory.ts` `MakeColumn`.
4. Run `npm run schemas:generate` and `npm run llms:generate`, then `npm run build`.

## Common mistakes

- Writing a JavaScript node for something a block, parameter or client action already does.
- Using a block, action or parameter that is not in `schemas/outsystems-data-grid.lowcode.json`.
- Passing a column's `Id` where the grid's `Id` is expected, or the other way round (`GridWidgetId` versus `ColumnWidgetId`).
- Calling `GridAPI.*` instead of `OutSystems.GridAPI.*`.
- Passing an object instead of a JSON string to `CreateGrid`, `CreateColumn` or `Filter.*`.
- Expecting an exception from a failed feature call: read `isSuccess` and `code` instead.
- Subscribing to a column event before `CreateColumn`.
- Writing Dropdown JSON with the class field name (`dropdownOptions`) instead of `datamap`.
- Using an enum member name where the value is expected (`ColumnType` values are the strings listed above).
- Editing the vendored Wijmo types or the generated Integration Studio templates.

## Machine-readable reference

- `schemas/outsystems-data-grid.lowcode.json`: the low-code surface (public blocks, parameters, placeholders, events, client and server actions, structures, enums, usage examples) and, per client action, the JavaScript function it wraps. Generated from the OutSystemsDataGrid module in Service Studio by `npm run lowcode:export` and `npm run lowcode:generate`; `npm run lowcode:validate` (run by `npm run build:lowcode`, not by the default build) checks it against the API file below.
- `schemas/outsystems-data-grid.api.json`: every public function with parameter types, all enums with values.
- `schemas/outsystems-data-grid.config.schema.json`: the JSON input types and the config classes (all keys optional; the source does not mark required ones).

The API and config files above are generated from the source by `npm run schemas:generate`
and the build fails when they are stale. The low-code file cannot be regenerated
by CI (only Service Studio can read the module): `build:lowcode` only validates it, and the default build does not check it.
