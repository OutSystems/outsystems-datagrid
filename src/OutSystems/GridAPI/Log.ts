/**
 * Namespace with the methods to control the troubleshooting log of the OutSystems Data Grid component.
 * Everything is kept in memory and is lost when the page is reloaded. Only the level is kept for the browser tab.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace OutSystems.GridAPI.Log {
	/**
	 * Removes the recorded messages.
	 *
	 * @export
	 */
	export function Clear(): void {
		OSFramework.DataGrid.Logging.Log.clear();
	}

	/**
	 * Records the configuration of every Grid on the page, its columns and their events, one Info message for
	 * each. It works at any level except Off. It never includes the data shown by the grids.
	 *
	 * @export
	 */
	export function Collect(): void {
		const grids = GridManager.GetAllGridIdsInPage()
			.map((gridID) => GridManager.GetGridById(gridID, false))
			.filter((grid) => grid !== undefined);
		OSFramework.DataGrid.Logging.Collector.collect(grids);
	}

	/**
	 * Copies the recorded messages to the clipboard. If the clipboard is not available, the text is printed
	 * in the console instead, unless the logging is Off.
	 *
	 * @export
	 * @returns {*}  {Promise<boolean>} True if the text reached the clipboard.
	 */
	export function Copy(): Promise<boolean> {
		return OSFramework.DataGrid.Logging.Log.copy();
	}

	/**
	 * Turns logging off. The messages already recorded are kept until Clear is called or the page is reloaded.
	 *
	 * @export
	 */
	export function Disable(): void {
		OSFramework.DataGrid.Logging.Log.disable();
	}

	/**
	 * Turns logging on at the given level and keeps it on for this browser tab.
	 * Logs can contain application data, so review them before sharing. Nothing is written to the browser
	 * console while logging is Off. Once it is on, warnings (Warn level and above) and errors (Error level and
	 * above) are also written to the console.
	 *
	 * @export
	 * @param {OSFramework.DataGrid.Logging.LogLevel} [level=OSFramework.DataGrid.Logging.LogLevel.Info] 0 Off, 1 Error, 2 Warn, 3 Info, 4 Debug.
	 * @returns {*}  {boolean} False if the level is not valid, in which case nothing changes.
	 */
	export function Enable(
		level: OSFramework.DataGrid.Logging.LogLevel = OSFramework.DataGrid.Logging.LogLevel.Info
	): boolean {
		return OSFramework.DataGrid.Logging.Log.enable(level);
	}

	/**
	 * Gets the active level.
	 *
	 * @export
	 * @returns {*}  {OSFramework.DataGrid.Logging.LogLevel} 0 Off, 1 Error, 2 Warn, 3 Info, 4 Debug.
	 */
	export function GetLevel(): OSFramework.DataGrid.Logging.LogLevel {
		return OSFramework.DataGrid.Logging.Log.getLevel();
	}

	/**
	 * Gets the recorded messages as text: the header on the first line and one JSON line per message after it.
	 *
	 * @export
	 * @returns {*}  {string}
	 */
	export function GetLogs(): string {
		return OSFramework.DataGrid.Logging.Log.getLogs();
	}

	/**
	 * Changes the maximum number of messages kept in memory (500 by default).
	 *
	 * @export
	 * @param {number} capacity A whole number of at least 1.
	 */
	export function SetCapacity(capacity: number): void {
		OSFramework.DataGrid.Logging.Log.setCapacity(capacity);
	}

	/**
	 * Records a message written by the application, so it appears in the same timeline as the messages of the
	 * grids. The name of the message is App. Messages are shortened and can end up in files shared with others,
	 * so they should not contain personal data.
	 *
	 * @export
	 * @param {OSFramework.DataGrid.Logging.LogLevel} level 1 Error, 2 Warn, 3 Info, 4 Debug. Other values are ignored.
	 * @param {string} message Text to record.
	 */
	export function Write(level: OSFramework.DataGrid.Logging.LogLevel, message: string): void {
		const text = String(message ?? '');
		const maxLength = OSFramework.DataGrid.Logging.LogConstants.MaxArgumentLength;
		const shortened = text.length > maxLength ? `${text.substring(0, maxLength - 3)}...` : text;
		const Log = OSFramework.DataGrid.Logging.Log;
		switch (level) {
			case OSFramework.DataGrid.Logging.LogLevel.Error:
				Log.error('App', null, shortened);
				break;
			case OSFramework.DataGrid.Logging.LogLevel.Warn:
				Log.warn('App', null, shortened);
				break;
			case OSFramework.DataGrid.Logging.LogLevel.Info:
				Log.info('App', null, shortened);
				break;
			case OSFramework.DataGrid.Logging.LogLevel.Debug:
				Log.debug('App', null, shortened);
				break;
		}
	}
}
