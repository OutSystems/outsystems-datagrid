/// <reference path="ClipboardExporter.ts" />
/// <reference path="ILogHeader.ts" />
/// <reference path="LogBuffer.ts" />
/// <reference path="LogConstants.ts" />
/// <reference path="LogLevel.ts" />
/// <reference path="LogPayload.ts" />
/// <reference path="LogSource.ts" />
/// <reference path="LogSerializer.ts" />
/// <reference path="SessionLogSettings.ts" />

// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace OSFramework.DataGrid.Logging {
	/**
	 * Troubleshooting log of the component. When it is off, a log call costs one comparison. When it is on,
	 * messages at or below the active level are kept in memory (up to a maximum number) until they are
	 * copied or the page is reloaded. Only the active level is kept across reloads of the browser tab.
	 *
	 * @export
	 * @class Logger
	 */
	export class Logger {
		private readonly _buffer: LogBuffer;
		private _header: ILogHeader;
		private _level: LogLevel;

		constructor(buffer: LogBuffer) {
			this._buffer = buffer;
			// The level is cached, so a log call never has to read the storage.
			this._level = SessionLogSettings.load();
			if (this._level !== LogLevel.Off) {
				this._warnAboutData();
			}
		}

		private _createHeader(): ILogHeader {
			return {
				componentCode: LogConstants.ComponentCode,
				componentVersion: Constants.OSDataGridVersion,
				formatVersion: LogConstants.FormatVersion,
				time: this._now(),
				wallClock: Date.now(),
			};
		}

		// Milliseconds since the page load, with one decimal: the browser does not give more precision than that.
		private _now(): number {
			return Math.round(performance.now() * 10) / 10;
		}

		// Warn and Error messages are also written to the console, but only when they are recorded, so nothing
		// reaches the console while logging is off.
		private _toConsole(level: LogLevel, name: string, source: LogSource, message: string): void {
			try {
				const id = typeof source === 'string' ? source : source?.widgetId;
				const where = id ? ` ${id}` : '';
				const text = `[DataGrid][${name}${where}] ${message}`;
				if (level === LogLevel.Error) {
					console.error(text);
				} else {
					console.warn(text);
				}
			} catch {
				// The console is not available.
			}
		}

		private _warnAboutData(): void {
			console.warn(
				`[DataGrid] Logging is on at level ${
					LogLevel[this._level]
				}. Logs are kept in memory and can contain application data. Review them before sharing.`
			);
		}

		private _write(level: LogLevel, name: string, source: LogSource, message: string, data?: LogPayload): void {
			// Logging must never break the component.
			try {
				this._header ??= this._createHeader();
				const value = data === undefined ? undefined : data();
				this._buffer.add({
					data: value === undefined ? undefined : LogSerializer.safeStringify(value),
					id: (typeof source === 'string' ? source : source?.widgetId) || LogConstants.NotAvailable,
					internalId: typeof source === 'string' ? undefined : source?.uniqueId,
					level,
					message,
					name,
					time: this._now(),
				});
			} catch {
				// Nothing to do: the message is lost.
			}
		}

		/**
		 * Records the call of a function of the public API at Info level. The data, usually the arguments of the call,
		 * is only recorded at Debug level, as it can contain application data.
		 *
		 * @param {string} name Name of the part of the API that was called.
		 * @param {LogSource} source Who the call is about: an object with widgetId and uniqueId, or only a widgetId.
		 * @param {string} message Name of the function that was called.
		 * @param {LogPayload} [data] Function that returns the data to record, only called at Debug level.
		 * @memberof Logger
		 */
		public apiCall(name: string, source: LogSource, message: string, data?: LogPayload): void {
			if (this._level >= LogLevel.Info) {
				this._write(LogLevel.Info, name, source, message, this._level >= LogLevel.Debug ? data : undefined);
			}
		}

		/**
		 * Removes the recorded messages.
		 *
		 * @memberof Logger
		 */
		public clear(): void {
			this._buffer.clear();
		}

		/**
		 * Copies the recorded messages to the clipboard. If the clipboard is not available, the text is
		 * printed in the console instead, unless the logging is Off.
		 *
		 * @returns {*}  {Promise<boolean>} True if the text reached the clipboard.
		 * @memberof Logger
		 */
		public async copy(): Promise<boolean> {
			try {
				return await ClipboardExporter.copy(this.getLogs(), this._level !== LogLevel.Off);
			} catch {
				return false;
			}
		}

		/**
		 * Records a message at Debug level (the most verbose one, also used for hot paths and values).
		 * On hot paths check isEnabled first, so the data function is not even created while logging is off.
		 *
		 * @param {string} name Name of the part of the component that logs.
		 * @param {LogSource} source Who logs: an object with widgetId and uniqueId, or only a widgetId.
		 * @param {string} message Message to record.
		 * @param {LogPayload} [data] Function that returns the data to record.
		 * @memberof Logger
		 */
		public debug(name: string, source: LogSource, message: string, data?: LogPayload): void {
			if (this._level >= LogLevel.Debug) {
				this._write(LogLevel.Debug, name, source, message, data);
			}
		}

		/**
		 * Turns logging off. The messages already recorded are kept until clear is called or the page is reloaded.
		 *
		 * @memberof Logger
		 */
		public disable(): void {
			this._level = LogLevel.Off;
			SessionLogSettings.save(LogLevel.Off);
		}

		/**
		 * Turns logging on at the given level and keeps it on for this browser tab.
		 *
		 * @param {LogLevel} [level=LogLevel.Info] Level to record: 0 Off, 1 Error, 2 Warn, 3 Info, 4 Debug.
		 * @returns {*}  {boolean} False if the level is not valid, in which case nothing changes. Nothing is
		 * written to the console in that case, as the console is only used while logging is on.
		 * @memberof Logger
		 */
		public enable(level: LogLevel = LogLevel.Info): boolean {
			if (typeof level !== 'number' || LogLevel[level] === undefined) {
				return false;
			}
			this._level = level;
			SessionLogSettings.save(level);
			if (level !== LogLevel.Off) {
				this._warnAboutData();
			}
			return true;
		}

		/**
		 * Records a message at Error level (exceptions and things that went wrong). It is also written to the
		 * console as an error, but only when logging is at Error level or above.
		 *
		 * @param {string} name Name of the part of the component that logs.
		 * @param {LogSource} source Who logs: an object with widgetId and uniqueId, or only a widgetId.
		 * @param {string} message Message to record.
		 * @param {LogPayload} [data] Function that returns the data to record.
		 * @memberof Logger
		 */
		public error(name: string, source: LogSource, message: string, data?: LogPayload): void {
			if (this._level >= LogLevel.Error) {
				this._write(LogLevel.Error, name, source, message, data);
				this._toConsole(LogLevel.Error, name, source, message);
			}
		}

		/**
		 * Gets the active level.
		 *
		 * @returns {*}  {LogLevel}
		 * @memberof Logger
		 */
		public getLevel(): LogLevel {
			return this._level;
		}

		/**
		 * Gets the recorded messages as text: the header on the first line and one JSON line per message after it.
		 *
		 * @returns {*}  {string}
		 * @memberof Logger
		 */
		public getLogs(): string {
			this._header ??= this._createHeader();
			return LogSerializer.toJsonLines(this._header, this._buffer.getAll());
		}

		/**
		 * Records a message at Info level (events that happen).
		 *
		 * @param {string} name Name of the part of the component that logs.
		 * @param {LogSource} source Who logs: an object with widgetId and uniqueId, or only a widgetId.
		 * @param {string} message Message to record.
		 * @param {LogPayload} [data] Function that returns the data to record.
		 * @memberof Logger
		 */
		public info(name: string, source: LogSource, message: string, data?: LogPayload): void {
			if (this._level >= LogLevel.Info) {
				this._write(LogLevel.Info, name, source, message, data);
			}
		}

		/**
		 * Tells if messages of the given level are being recorded. Use it before building expensive data on hot paths.
		 *
		 * @param {LogLevel} level Level to check.
		 * @returns {*}  {boolean}
		 * @memberof Logger
		 */
		public isEnabled(level: LogLevel): boolean {
			return level > LogLevel.Off && this._level >= level;
		}

		/**
		 * Changes the maximum number of messages kept in memory.
		 *
		 * @param {number} capacity New maximum, a whole number of at least 1.
		 * @memberof Logger
		 */
		public setCapacity(capacity: number): void {
			this._buffer.setCapacity(capacity);
		}

		/**
		 * Records an Info message at any active level, unless logging is Off. Used by the on-demand collection
		 * of configurations, which must work even when the level is Error or Warn.
		 *
		 * @param {string} name Name of the part of the component that logs.
		 * @param {LogSource} source Who logs: an object with widgetId and uniqueId, or only a widgetId.
		 * @param {string} message Message to record.
		 * @param {LogPayload} [data] Function that returns the data to record.
		 * @memberof Logger
		 */
		public snapshot(name: string, source: LogSource, message: string, data?: LogPayload): void {
			if (this._level > LogLevel.Off) {
				this._write(LogLevel.Info, name, source, message, data);
			}
		}

		/**
		 * Records a message at Warn level (paths and situations that should not happen). It is also written to
		 * the console as a warning, but only when logging is at Warn level or above.
		 *
		 * @param {string} name Name of the part of the component that logs.
		 * @param {LogSource} source Who logs: an object with widgetId and uniqueId, or only a widgetId.
		 * @param {string} message Message to record.
		 * @param {LogPayload} [data] Function that returns the data to record.
		 * @memberof Logger
		 */
		public warn(name: string, source: LogSource, message: string, data?: LogPayload): void {
			if (this._level >= LogLevel.Warn) {
				this._write(LogLevel.Warn, name, source, message, data);
				this._toConsole(LogLevel.Warn, name, source, message);
			}
		}
	}
}
