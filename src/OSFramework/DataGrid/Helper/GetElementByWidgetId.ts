// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace OSFramework.DataGrid.Helper {
	export function GetElementByWidgetId(widgetId: string): HTMLElement {
		const obj = document.getElementById(widgetId);

		if (obj) return obj;

		OSFramework.DataGrid.Logging.Log.error('Grid', null, `Object '${widgetId}' not found`);
		throw new Error(`Object with name '${widgetId}' not found.`);
	}
}
