// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace OSFramework.DataGrid.Logging {
	/**
	 * Something that has a public identifier (widgetId) and an internal one (uniqueId), like a grid or a column.
	 *
	 * @export
	 * @interface ILogSource
	 */
	export interface ILogSource {
		/** Identifier created by the component, only known inside it. */
		uniqueId: string;
		/** Identifier of the widget in the page, the one the developer knows. */
		widgetId: string;
	}

	/**
	 * Who is logging: an object with a widgetId and a uniqueId, or only a widgetId when the uniqueId is not known
	 * (for example in the public API, which only receives the widgetId), or null when nothing is known
	 * (for example in a helper).
	 */
	export type LogSource = ILogSource | string | null;
}
