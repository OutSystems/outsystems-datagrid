// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace OSFramework.DataGrid.Event.Grid {
	/**
	 * Class that will be responsible for managing the events of the grid.
	 *
	 * @export
	 * @class GridEventsManager
	 * @extends {AbstractEventsManager<GridEventType, OSFramework.DataGrid.Grid.IGrid>}
	 */
	export class GridEventsManager extends AbstractEventsManager<GridEventType, OSFramework.DataGrid.Grid.IGrid> {
		private _grid: OSFramework.DataGrid.Grid.IGrid;

		constructor(grid: OSFramework.DataGrid.Grid.IGrid) {
			super();
			this._grid = grid;
		}

		private _getLogDetails(event: GridEventType, args: unknown[]): Record<string, unknown> {
			const details: Record<string, unknown> = { gridId: this._grid.widgetId };
			// Values (the clicked row, the changed rows, the filter values) are only logged at Debug level.
			const withValues = Logging.Log.isEnabled(Logging.LogLevel.Debug);

			switch (event) {
				case GridEventType.OnCellClick: {
					const [columnId, rowNumber, binding, row] = args;
					details.binding = binding;
					details.columnId = columnId;
					details.rowNumber = rowNumber;
					if (withValues) {
						details.row = row;
					}
					break;
				}
				case GridEventType.OnColumnPickerChange: {
					const [columnId, binding, isVisible] = args;
					details.binding = binding;
					details.columnId = columnId;
					details.isVisible = isVisible;
					break;
				}
				case GridEventType.OnDataChange: {
					const changes = args[0] as OSStructure.DataChanges;
					details.totalRows = changes?.totalRows;
					if (Array.isArray(changes?.changedRows)) {
						details.changedRowsCount = changes.changedRows.length;
					}
					if (withValues) {
						details.changedRows = changes?.changedRows;
					}
					break;
				}
				case GridEventType.OnFiltersChange: {
					const filters = args[0] as OSStructure.ActiveFilter[];
					if (Array.isArray(filters)) {
						details.filteredBindings = filters.map((filter) => filter.binding);
					}
					if (withValues) {
						details.filters = filters;
					}
					break;
				}
				case GridEventType.OnSortChange:
					details.sort = args[0];
					break;
			}
			return details;
		}

		protected getInstanceOfEventType(
			eventType: GridEventType
		): OSFramework.DataGrid.Event.IEvent<OSFramework.DataGrid.Grid.IGrid> {
			let event: OSFramework.DataGrid.Event.IEvent<OSFramework.DataGrid.Grid.IGrid>;

			switch (eventType) {
				case GridEventType.Initialized:
					event = new GridInitializedEvent();
					break;
				case GridEventType.OnFiltersChange:
					event = new GridOnFiltersChangeEvent();
					break;
				case GridEventType.OnSortChange:
					event = new GridOnSortChangeEvent();
					break;
				case GridEventType.SearchEnded:
					event = new GridSearchEndEvent();
					break;
				case GridEventType.OnDataChange:
					event = new GridOnDataChangeEvent();
					break;
				case GridEventType.OnCellClick:
					event = new GridOnCellClickEvent();
					break;
				case GridEventType.OnColumnPickerChange:
					event = new OnColumnPickerChangeEvent();
					break;
				default:
					Logging.Log.error('GridEvents', this._grid, `Unsupported event: ${eventType}`);
					throw new Error(`The event '${eventType}' is not supported in a grid`);
					break;
			}
			return event;
		}

		public addHandler(eventType: GridEventType, handler: OSFramework.DataGrid.Callbacks.OSGrid.Event): void {
			//if the grid is already ready, fire immediatly the event.
			if (eventType === GridEventType.Initialized && this._grid.isReady) {
				Logging.Log.info('GridEvents', this._grid, 'Raised', () => ({
					event: eventType,
					gridId: this._grid.widgetId,
					late: true,
					listeners: 1,
				}));
				//make the invocation of the handler assync.
				Helper.AsyncInvocation(handler, this._grid.widgetId, this._grid);
			} else {
				super.addHandler(eventType, handler);
			}
		}

		public trigger(
			event: GridEventType,
			// eslint-disable-next-line @typescript-eslint/no-unused-vars
			gridObj: OSFramework.DataGrid.Grid.IGrid,
			// eslint-disable-next-line @typescript-eslint/explicit-module-boundary-types
			...args
		): void {
			// Checked here too, so the function that builds the details is not even created while logging is off.
			if (Logging.Log.isEnabled(Logging.LogLevel.Info)) {
				this.logRaised('GridEvents', this._grid, event, () => this._getLogDetails(event, args));
			}
			if (this.events.has(event)) {
				this.events.get(event).trigger(gridObj, gridObj.widgetId, ...args);
			}
		}
	}
}
