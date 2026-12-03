// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace OSFramework.DataGrid.Event.Feature {
	/**
	 * Class that will be responsible for managing the events of the context menu.
	 *
	 * @export
	 * @class ContextMenuEventManager
	 * @extends {AbstractEventsManager<ContextMenuEventType, string>}
	 */
	export class ContextMenuEventManager extends AbstractEventsManager<ContextMenuEventType, string> {
		private _contextMenu: OSFramework.DataGrid.Feature.IContextMenu;

		// eslint-disable-next-line @typescript-eslint/no-unused-vars
		constructor(contextMenu: OSFramework.DataGrid.Feature.IContextMenu) {
			super();
			this._contextMenu = contextMenu;
		}

		protected getInstanceOfEventType(eventType: ContextMenuEventType): Event.IEvent<string> {
			let event: Event.IEvent<string>;

			switch (eventType) {
				case ContextMenuEventType.Opening:
					event = new OpeningContextMenu();
					break;
				case ContextMenuEventType.Toggle:
					event = new ToggleContextMenu();
					break;
				default:
					Logging.Log.error('ContextMenuEvents', this._contextMenu.grid, `Unsupported event: ${eventType}`);
					throw new Error(`The event '${eventType}' is not supported in a context menu`);
					break;
			}
			return event;
		}

		public trigger(event: ContextMenuEventType): void {
			// Checked here too, so the function that builds the details is not even created while logging is off.
			if (Logging.Log.isEnabled(Logging.LogLevel.Info)) {
				this.logRaised('ContextMenuEvents', this._contextMenu.grid, event, () => ({
					columnId: this._contextMenu.columnId,
					gridId: this._contextMenu.grid.widgetId,
					isOpening: this._contextMenu.isOpening,
				}));
			}
			if (this.events.has(event)) {
				this.events
					.get(event)
					.trigger(this._contextMenu.grid.widgetId, this._contextMenu.columnId, this._contextMenu.isOpening);
			}
		}
	}
}
