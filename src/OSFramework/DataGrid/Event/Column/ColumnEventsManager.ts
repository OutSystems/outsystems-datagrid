// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace OSFramework.DataGrid.Event.Column {
	/**
	 * Class that will be responsible for managing the events of grid columns.
	 *
	 * @export
	 * @class ColumnEventsManager
	 * @extends {AbstractEventsManager<ColumnEventType, string>}
	 */
	export class ColumnEventsManager extends AbstractEventsManager<ColumnEventType, string> {
		private _column: OSFramework.DataGrid.Column.IColumn;

		// eslint-disable-next-line @typescript-eslint/no-unused-vars
		constructor(column: OSFramework.DataGrid.Column.IColumn) {
			super();
			this._column = column;
		}

		private _getLogDetails(
			eventType: ColumnEventType,
			value: string,
			oldValue: string,
			rowNumber: number
		): Record<string, unknown> {
			const details: Record<string, unknown> = {
				columnId: this._column.widgetId,
				gridId: this._column.grid.widgetId,
			};
			// Values (the clicked row, the old and new cell values) are only logged at Debug level.
			const withValues = Logging.Log.isEnabled(Logging.LogLevel.Debug);

			switch (eventType) {
				case ColumnEventType.ActionClick:
				case ColumnEventType.ImageClick:
					if (withValues) {
						details.row = value;
					}
					break;
				case ColumnEventType.OnCellValueChange:
					details.rowNumber = rowNumber;
					if (withValues) {
						details.newValue = value;
						details.oldValue = oldValue;
					}
					break;
				case ColumnEventType.OnColumnReorder:
					details.index = this._column.provider.index;
					break;
			}
			return details;
		}

		protected getInstanceOfEventType(eventType: ColumnEventType): Event.IEvent<string> {
			let event: Event.IEvent<string>;

			switch (eventType) {
				case ColumnEventType.ActionClick:
					event = new ActionColumnClick();
					break;
				case ColumnEventType.ImageClick:
					event = new ImageColumnClick();
					break;
				case ColumnEventType.OnCellValueChange:
					event = new OnCellValueChange();
					break;
				case ColumnEventType.OnColumnReorder:
					event = new OnColumnReorder();
					break;
				default:
					Logging.Log.error('ColumnEvents', this._column, `Unsupported event: ${eventType}`);
					throw new Error(`The event '${eventType}' is not supported in a column`);
					break;
			}
			return event;
		}

		/**
		 * Trigger the specific events depending on the event type specified
		 * @param eventType Type of the event currently supported in the Column element.
		 * @param value Value to be passed to OS in the type of a string.
		 * @param rowNumber (Optional) Number of the row in which the event ocurrs.
		 */
		public trigger(eventType: ColumnEventType, value: string, oldValue?: string, rowNumber?: number): void {
			// Checked here too, so the function that builds the details is not even created while logging is off.
			if (Logging.Log.isEnabled(Logging.LogLevel.Info)) {
				this.logRaised('ColumnEvents', this._column, eventType, () =>
					this._getLogDetails(eventType, value, oldValue, rowNumber)
				);
			}
			if (this.events.has(eventType)) {
				const handlerEvent = this.events.get(eventType);

				switch (eventType) {
					case ColumnEventType.ActionClick:
					case ColumnEventType.ImageClick:
						handlerEvent.trigger(
							this._column.grid.widgetId, // ID of Grid block that was clicked.
							this._column.widgetId, // ID of Action Column block that was clicked.
							value // In this case the value is the JSON Serialization of the line in which the action column that clicked is located.
						);
						break;
					case ColumnEventType.OnCellValueChange:
						handlerEvent.trigger(
							this._column.grid.widgetId, // ID of Grid block where the cell value has changed.
							this._column.widgetId, // ID of the Column block in which the cell value has changed.
							rowNumber, // Number of the row in which the cell value has changed.
							oldValue, // Value of the cell before its value has changed (Old)
							value // Value of the cell after its value has changed (New)
						);
						break;
					case ColumnEventType.OnColumnReorder:
						handlerEvent.trigger(
							this._column.grid.widgetId, // ID of Grid block where the cell value has changed.
							this._column.widgetId, // ID of the Column block in which the cell value has changed.
							this._column.provider.index // Number of the row in which the cell value has changed.
						);
						break;
					default:
						Logging.Log.error('ColumnEvents', this._column, `Unsupported event: ${eventType}`);
						throw new Error(`The event '${eventType}' is not supported in a column`);
						break;
				}
			}
		}
	}
}
