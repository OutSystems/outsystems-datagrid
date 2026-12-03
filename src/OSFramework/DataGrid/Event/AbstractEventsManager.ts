// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace OSFramework.DataGrid.Event {
	/**
	 * This class is a Manager of events. It will be used by the Grid/Columns/etc in order to support
	 * the listenning of the different events supported by the parent element.
	 * You can almost think of it, as the object that works underneath "document.addEventListener()" API - which will
	 * be equivalent to out "GridAPI.GridManager.Events.Subscribe()".
	 *
	 * @export
	 * @abstract
	 * @class AbstractEventsManager
	 * @template ET type events that this manager will be handling (e.g. GridEventType, ColumnEventTypes, ...)
	 * @template D  this will the type of Data to be passed, by default to the handlers.
	 */
	export abstract class AbstractEventsManager<ET, D> implements Logging.ILogConfigSource {
		private _events: Map<ET, Event.IEvent<D>>;

		constructor() {
			this._events = new Map<ET, Event.IEvent<D>>();
		}

		public get events(): Map<ET, Event.IEvent<D>> {
			return this._events;
		}

		/**
		 * Records, at Info level, that an event is being raised: which event, to how many listeners (0 when
		 * nobody listens) and the details given. Values must only be part of the details at Debug level.
		 *
		 * @protected
		 * @param {string} name Name to log under (for example GridEvents).
		 * @param {string} id Id of the instance that owns the events.
		 * @param {ET} eventType Event being raised.
		 * @param {() => Record<string, unknown>} details Function that returns the details, only called when logging.
		 * @memberof AbstractEventsManager
		 */
		protected logRaised(
			name: string,
			source: Logging.LogSource,
			eventType: ET,
			details: () => Record<string, unknown>
		): void {
			if (Logging.Log.isEnabled(Logging.LogLevel.Info)) {
				Logging.Log.info(name, source, 'Raised', () => ({
					event: eventType,
					listeners: this._events.get(eventType)?.getHandlersCount() ?? 0,
					...details(),
				}));
			}
		}

		public addHandler(eventType: ET, handler: Callbacks.Generic): void {
			if (this._events.has(eventType)) {
				this._events.get(eventType).addHandler(handler);
			} else {
				const ev = this.getInstanceOfEventType(eventType);
				ev.addHandler(handler);
				this._events.set(eventType, ev);
			}
		}

		/**
		 * Gets the number of handlers listening to each event that has at least one handler (or had one).
		 *
		 * @returns {*}  {object}
		 * @memberof AbstractEventsManager
		 */
		public getLogConfig(): object {
			const listeners: Record<string, number> = {};
			this._events.forEach((event, eventType) => {
				listeners[String(eventType)] = event.getHandlersCount();
			});
			return { listeners: Object.keys(listeners).length !== 0 ? listeners : '0' };
		}

		public hasHandlers(eventType: ET): boolean {
			let returnValue = false;
			if (this._events.has(eventType)) {
				const event = this._events.get(eventType);
				returnValue = event.hasHandlers();
			}
			return returnValue;
		}

		public removeHandler(eventType: ET, handler: Callbacks.Generic): void {
			if (this._events.has(eventType)) {
				const event = this._events.get(eventType);
				event.removeHandler(handler);
			}
		}

		// eslint-disable-next-line @typescript-eslint/no-unused-vars, @typescript-eslint/explicit-module-boundary-types
		public trigger(eventType: ET, data?: D, ...args): void {
			if (this._events.has(eventType)) {
				this._events.get(eventType).trigger(data);
			}
		}

		/**
		 * This method will be responsible for creating the correct instance of the Event
		 * based in the EventType that is passed.
		 *
		 * @protected
		 * @abstract
		 * @param {ET} eventType Type of the event that will we need an instance of.
		 * @returns {*}  {IEvent<D>} Instance of the event.
		 * @memberof AbstractEventsManager
		 */
		protected abstract getInstanceOfEventType(eventType: ET): Event.IEvent<D>;
	}
}
