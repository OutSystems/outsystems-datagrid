# ADR-0011: Troubleshooting log for the DataGrid

## Status

Proposed

## Context

Problems with the DataGrid are investigated from the browser of the person who sees them. Today nothing records which API calls ran, in which order, on which grid, or which errors were thrown. Errors reach the caller as strings or thrown values, most of them without the grid or the values involved. To reproduce an issue, support and engineers need the customer's application or a screen share.

The library module also had a low-code logging placeholder (`LogEvent`, `SetLogVerbosity` and the `Verbosity` and `LogType` static entities) that recorded nothing, while about 40 places called it.

The same need exists in the other OutSystems frontend components (OutSystems UI, Maps, Charts and Mobile UI), so the DataGrid is the base that the others will copy (ROU-12415).

## Decision Drivers

-   Give support and engineers a reproducible timeline taken from the customer's own browser.
-   No cost for the people who do not use it: off by default, nothing written to the console while off.
-   A small, bounded memory footprint, also in long sessions.
-   No application data leaving the browser, and no surprises about what the log contains.
-   One place to look: high-code, framework and low-code messages share the same timeline.
-   A structure that is simple to replicate in the other components.

## Decision Outcome

Add a built-in troubleshooting log to the DataGrid, off by default.

### How it works

-   **Where.** The classes live in `src/OSFramework/DataGrid/Logging/`. `OutSystems.GridAPI.Log` is only a wrapper.
-   **Activation.** Per browser tab. Only the level is kept (sessionStorage), never the messages. Enabling without a level uses Info.
-   **Levels.** Off (0), Error (1), Warn (2), Info (3), Debug (4). They are write-time thresholds: a message is recorded when its level is at or below the active one.
-   **Storage.** A memory ring buffer (500 entries by default, changeable). The oldest entries are discarded first.
-   **Entries.** One JSON line per entry plus a header line. Each entry has `time` (milliseconds since page load, one decimal), `level`, `name`, `id` (the widget id, `N/A` when unknown), `internalId` (the unique id, only when a grid or column is passed), `message` and `data`. Sources can be a grid or column, a widget id string, or `null` (helpers with no grid).
-   **Data.** `data` is passed as a closure, so it is only built when the level allows it. It is limited to 10000 characters, and the data set a grid receives is limited to its first 10 rows (Debug only).
-   **Export.** `Copy` sends the text to the clipboard, with a console fallback that is only used when logging is not off. `GetLogs` returns it, `Clear` empties the buffer.
-   **Console.** Nothing is written while logging is off. When it is on, a warning reminds that logs can contain application data, and Warn and Error messages also reach the console, only when they are recorded.
-   **Safety.** Logging never throws, also with a null source. Helpers without state are static or abstract classes; the Logger is a class.

### What is logged

-   **API calls.** Every public GridAPI function (except trivial lookups such as `GetColumnById`) records an Info entry with the function name. Its arguments are recorded only at Debug. Calls with no grid use `#ALL-GRIDS#` and deprecation warnings use `#API#` as the id.
-   **Lifecycle and events.** Grid, column and data source log their lifecycle. The three event managers log each raised event with the number of listeners; values only at Debug. The event triggers check `isEnabled` first, so the details closure is not even created while logging is off.
-   **Errors.** Every `throw` logs an error first, with a short message that names what failed and the ids or values involved (`<label> (<context>)`), and every throw is `throw new Error(...)`. Error logs in the API layer use the same name as the `apiCall` of that function. `CreateApiResponse` also logs the exceptions it catches and the "grid not found or not ready" case. Row keys are application data, so they are only recorded at Debug.
-   **Configuration on demand.** `Collect` writes one snapshot per grid, column and events manager, at any active level. Below Debug each snapshot is a safe summary (counts, `isReady`, column type); the full configuration is only recorded at Debug.
-   **Low-code.** The library module has private actions `EnableLog`, `DisableLog`, `LogError`, `LogWarn`, `LogInfo` and `LogDebug`. The log actions call `OutSystems.GridAPI.Log.Write`, which records the message under the name `App`, shortened to 200 characters, so application messages share the timeline of the grid. The old `LogEvent` placeholder, `SetLogVerbosity` and the `Verbosity` and `LogType` static entities were removed: 39 of their 40 calls repeated what the high-code already logs and were deleted, and the remaining one now uses `LogDebug`.

### Value

-   Support gets the sequence of calls, grids, events and errors from the customer's browser, without access to the application.
-   Bug reports carry the same evidence every time, instead of temporary `console.log` statements added and removed per investigation.
-   An error entry names the grid and the values, so one entry usually points to the cause.
-   Low-code developers can add their own messages and turn the log on without writing JavaScript.
-   The same classes and conventions can be copied to the other components.

### Cost

Measured with a Node harness (Node 24, V8 heap after garbage collection) on the compiled framework, with a full buffer of 500 entries.

Memory kept by a full buffer:

| Scenario | Total | Per entry | After `Clear()` |
|---|---|---|---|
| Info: API call, no data | 101 KB | 207 B | 25 KB |
| Debug: API call with arguments | 131 KB | 268 B | 32 KB |
| Debug: grid configuration snapshot (60 + 60 options) | 1.2 MB | 2.5 KB | 46 KB |
| Debug: "Data set" (10 rows x 20 columns) | 4.1 MB | 8.4 KB | 11 KB |
| Worst case: data at the 10000-character limit | 5.0 MB | 10.2 KB | 8 KB |

-   Memory grows linearly with the capacity. At Debug with "Data set" entries it is 4 MB at 500, 16 MB at 2000 and 80 MB at 10000.
-   It is bounded in long sessions: 1,000,000 writes at capacity 500 showed a flat trend.
-   Exporting 500 worst-case entries produces 4.8 MB of text in about 4 ms, and nothing stays in memory once the text is released.

Time per call (2,000,000 calls each):

| Situation | Cost |
|---|---|
| No logging call (reference) | 1 ns |
| Off, `apiCall` with a data closure | 18 ns |
| Off, `error()` not recorded | 15 ns |
| Info, `apiCall` recorded (no data) | 299 ns |
| Debug, `apiCall` recorded with data | 1.8 us |

A recorded call at Info costs about 0.3 microseconds, which is negligible next to the work of any GridAPI function. The cost while off is mostly the closure; it is avoided on the hot event triggers with the `isEnabled` check.

Privacy: Debug messages can contain application data. For that reason the log warns in the console when it is turned on, keeps only the first 10 rows of a data set, keeps row keys out of messages below Debug, limits each entry to 10000 characters, and never sends anything out of the browser: the person who turns it on decides what to copy and share. Application messages written through the low-code actions should not contain personal data.

### Consequences

Positive:

-   Issues can be diagnosed from an exported log, without the customer's application.
-   Errors carry a context that did not exist before.
-   One logging model for the framework, the API and the low-code layer.

Negative:

-   Up to about 5 MB of memory while it is on at Debug with a full buffer, and none while it is off.
-   Each new public function must call `apiCall`, and each new throw must log first.
-   Thrown values are now `Error` objects, so `CreateApiResponse` returns a real `message` where string throws gave none. This is worth a release note.
-   The removed low-code placeholder entities (`Verbosity`, `LogType`) and the `LogEvent` action are a breaking change for any module that referenced them.

## Class diagram

```mermaid
classDiagram
direction TB

class LogLevel {
  <<enumeration>>
  Off = 0
  Error = 1
  Warn = 2
  Info = 3
  Debug = 4
}

class ILogSource {
  <<interface>>
  +widgetId string
  +uniqueId string
}

class LogSource {
  <<type>>
  ILogSource or string or null
}

class LogPayload {
  <<type>>
  closure returning the data
}

class ILogEntry {
  <<interface>>
  +time number
  +level LogLevel
  +name string
  +id string
  +internalId string
  +message string
  +data string
}

class ILogHeader {
  <<interface>>
  +componentCode string
  +componentVersion string
  +formatVersion number
  +wallClock number
  +time number, one decimal
}

class LogConstants {
  <<namespace>>
  DefaultCapacity = 500
  MaxDataRows = 10
  MaxArgumentLength = 200
  NotAvailable = N/A
  StorageKey
}

class Logger {
  -_level LogLevel
  -_buffer LogBuffer
  -_header ILogHeader
  -_now() number
  +enable(level) boolean
  +disable()
  +getLevel() LogLevel
  +isEnabled(level) boolean
  +error(name, source, message, data)
  +warn(name, source, message, data)
  +info(name, source, message, data)
  +debug(name, source, message, data)
  +snapshot(name, source, message, data)
  +apiCall(name, source, message, data)
  +getLogs() string
  +clear()
  +setCapacity(capacity)
}

class Log {
  <<instances>>
  Log = Logger
  Collector = ConfigCollector
}

class SessionLogSettings {
  <<static>>
  +load() LogLevel
  +save(level)
}

class LogBuffer {
  -_capacity number
  -_entries ILogEntry[]
  +add(entry)
  +getAll() ILogEntry[]
  +clear()
  +setCapacity(capacity)
}

class LogSerializer {
  <<abstract>>
  +toJsonLines(header, entries) string
  +safeStringify(value) string
}

class ClipboardExporter {
  <<abstract>>
  +copy(text) Promise~boolean~
}

class ConfigCollector {
  -_logger Logger
  +collect(grids)
}

class ILogConfigSource {
  <<interface>>
  +getLogConfig() object
}

class GridAPILog {
  <<OutSystems.GridAPI.Log>>
  +Enable(level) boolean
  +Disable()
  +GetLevel() LogLevel
  +Collect()
  +Copy() Promise~boolean~
  +GetLogs() string
  +Clear()
  +SetCapacity(capacity)
  +Write(level, message)
}

class LowCodeActions {
  <<library module private>>
  EnableLog(level)
  DisableLog()
  LogError(message)
  LogWarn(message)
  LogInfo(message)
  LogDebug(message)
}

class ThrowSites {
  <<every throw>>
  Log.error first
  then throw new Error
}

class GridAPIFunctions {
  <<every public API function>>
  calls Log.apiCall first
  same name as the error logs
}

class GridManager
class AbstractGrid {
  +uniqueId string
  +widgetId string
  +getLogConfig() object
}
class AbstractColumn {
  +uniqueId string
  +widgetId string
  +getLogConfig() object
}
class AbstractDataSource {
  +setData(data)
}

class IEvent {
  <<interface>>
  +hasHandlers() boolean
  +getHandlersCount() number
}
class AbstractEventsManager {
  +events Map
  #logRaised(name, source, eventType, details)
  +getLogConfig() object
}
class GridEventsManager
class ColumnEventsManager
class ContextMenuEventManager

Log *-- Logger : one instance
Log *-- ConfigCollector : one instance
Logger --> LogBuffer : owns
Logger --> SessionLogSettings : level survives reload
Logger --> ILogHeader : created at the first entry
Logger --> LogSerializer : getLogs uses
Logger ..> LogConstants
Logger ..> LogSource : who is logging
Logger ..> LogPayload : runs only when allowed
LogSource ..> ILogSource
LogBuffer o-- ILogEntry : holds many
ILogEntry --> LogLevel
Logger ..> LogLevel

GridAPILog ..> Logger : wrapper
GridAPILog ..> ClipboardExporter : Copy uses
GridAPILog ..> ConfigCollector : Collect delegates
GridAPIFunctions ..> Logger : apiCall with the widgetId only
ThrowSites ..> Logger : error before the throw
LowCodeActions ..> GridAPILog : JavaScript node
GridAPILog ..> Logger : Write records App messages

ConfigCollector --> Logger : one snapshot per object
ConfigCollector --> GridManager : all grids on the page
ConfigCollector ..> ILogConfigSource : reads configs

GridManager o-- AbstractGrid
AbstractGrid o-- AbstractColumn
AbstractGrid o-- AbstractDataSource
AbstractGrid --> GridEventsManager
AbstractColumn --> ColumnEventsManager
AbstractGrid ..|> ILogConfigSource
AbstractColumn ..|> ILogConfigSource
AbstractEventsManager ..|> ILogConfigSource
AbstractGrid ..|> ILogSource
AbstractColumn ..|> ILogSource

AbstractEventsManager o-- IEvent : one per event type
GridEventsManager --|> AbstractEventsManager
ColumnEventsManager --|> AbstractEventsManager
ContextMenuEventManager --|> AbstractEventsManager

AbstractGrid ..> Logger : lifecycle, passes itself
AbstractColumn ..> Logger : lifecycle, passes itself
AbstractDataSource ..> Logger : Data set, passes the parent grid
AbstractEventsManager ..> Logger : event raised
```

Existing classes: `GridManager`, `AbstractGrid`, `AbstractColumn`, `AbstractDataSource`, `IEvent`, `AbstractEventsManager` and its three subclasses. Every other class is new. `data` in the log methods is a closure, so it only runs when the level allows it. Provider classes (`FlexGrid`, `ContextMenu`, `ToolTip` and some columns) also call the Logger and pass themselves or their grid; they are not drawn. The concrete event classes are not drawn either. `time` in entries and header has one decimal. All logging classes live in `OSFramework.DataGrid.Logging`; `OutSystems.GridAPI.Log` is only a wrapper.

## Links

-   ROU-12415

## Date

2026-12-03
