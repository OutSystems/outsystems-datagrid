/// <reference path="ILogConfigSource.ts" />
/// <reference path="Logger.ts" />
/// <reference path="LogSource.ts" />

// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace OSFramework.DataGrid.Logging {
	/**
	 * Records the configuration of what exists on the page, on demand: first every grid, then the columns of
	 * each grid, then the events. Each object gets its own Info message, which is recorded at any active
	 * level except Off.
	 *
	 * @export
	 * @class ConfigCollector
	 */
	export class ConfigCollector {
		private readonly _logger: Logger;

		constructor(logger: Logger) {
			this._logger = logger;
		}

		private _record(name: string, logSource: LogSource, source: ILogConfigSource): void {
			if (source === undefined) {
				return;
			}
			this._logger.snapshot(name, logSource, 'Config', () => {
				// Keep a message for the object even if it cannot describe itself.
				try {
					return source.getLogConfig();
				} catch (error) {
					return { error: String(error) };
				}
			});
		}

		/**
		 * Records the configuration of the given grids, their columns and their events.
		 *
		 * @param {Grid.IGrid[]} grids Grids to describe.
		 * @memberof ConfigCollector
		 */
		public collect(grids: Grid.IGrid[]): void {
			if (this._logger.getLevel() === LogLevel.Off) {
				return;
			}
			// Logging must never break the component.
			try {
				grids.forEach((grid) => this._record('Grid', grid, grid));

				grids.forEach((grid) => grid.getColumns().forEach((column) => this._record('Column', column, column)));

				grids.forEach((grid) => {
					this._record('GridEvents', grid, grid.gridEvents);
					this._record('ContextMenuEvents', grid, grid.features?.contextMenu?.contextMenuEvents);
					grid.getColumns().forEach((column) => {
						// Group columns have no events, and asking them would log an error.
						if (column.columnType !== Enum.ColumnType.Group && column.hasEvents) {
							this._record('ColumnEvents', column, column.columnEvents);
						}
					});
				});
			} catch {
				// Nothing to do: whatever was not recorded is lost.
			}
		}
	}
}
