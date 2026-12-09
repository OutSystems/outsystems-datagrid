namespace OutSystems.GridAPI.ColumnManager.Events {
	/**
	 * API method to subscribe to events of a specific column.
	 *
	 * @export
	 * @param {string} columnID column in which to attach to an event.
	 * @param {OSFramework.DataGrid.Event.Column.ColumnEventType} eventName event to which attach to.
	 * @param {OSFramework.DataGrid.Callbacks.OSColumn.ClickEvent} callback to be invoked qhen the event occurs.
	 */
	export function Subscribe(
		columnID: string,
		eventName: OSFramework.DataGrid.Event.Column.ColumnEventType,
		// eslint-disable-next-line
		callback: OSFramework.DataGrid.Callbacks.OSColumn.ClickEvent
	): void {
		OSFramework.DataGrid.Logging.Log.apiCall('GridAPI.ColumnManager.Events', columnID, 'Subscribe', () => ({
			eventName,
			hasCallback: typeof callback === 'function',
			callback: typeof callback === 'function' ? (callback?.name ?? 'anonymous') : 'not a function',
		}));
		const column = GetColumnById(columnID);
		//TODO: [RGRIDT-636] in case the column is not found we should trigger an error.
		column.columnEvents.addHandler(eventName, callback);
	}
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace GridAPI.ColumnManager.Events {
	/**
	 * API method to subscribe to events of a specific column.
	 *
	 * @export
	 * @param {string} columnID column in which to attach to an event.
	 * @param {OSFramework.DataGrid.Event.Column.ColumnEventType} eventName event to which attach to.
	 * @param {OSFramework.DataGrid.Callbacks.OSColumn.ClickEvent} callback to be invoked qhen the event occurs.
	 */
	export function Subscribe(
		columnID: string,
		eventName: OSFramework.DataGrid.Event.Column.ColumnEventType,
		// eslint-disable-next-line
		callback: OSFramework.DataGrid.Callbacks.OSColumn.ClickEvent
	): void {
		OSFramework.DataGrid.Logging.Log.warn(
			'Deprecation',
			'#API#',
			`${OSFramework.DataGrid.Logging.LogConstants.DeprecationMessage} 'OutSystems.GridAPI.ColumnManager.Events.Subscribe()'`
		);
		return OutSystems.GridAPI.ColumnManager.Events.Subscribe(columnID, eventName, callback);
	}
}
