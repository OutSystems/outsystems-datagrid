// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace OSFramework.DataGrid.Logging.LogConstants {
	/* Three letters that identify this component in the exported logs. */
	export const ComponentCode = 'DGR';
	/* Default number of entries kept in memory. The oldest entries are discarded first. */
	export const DefaultCapacity = 500;
	/* Start of the message written when a deprecated API is used. */
	export const DeprecationMessage = 'This API is deprecated please use the new api';
	/* Version of the shape of the exported lines. Increase it when the shape changes. */
	export const FormatVersion = 1;
	/* Maximum length of a text argument or result of an API call, or of a message written by the application, before it is shortened in the log. */
	export const MaxArgumentLength = 200;
	/* Maximum length of the serialized data of one entry. Longer data is replaced by a truncated preview. */
	export const MaxDataLength = 10000;
	/* Maximum number of rows of the data received by a grid that are written to the log (Debug level only). */
	export const MaxDataRows = 10;
	/* Text written as the id of a message when the widget id is not known. */
	export const NotAvailable = 'N/A';
	/* sessionStorage key that keeps the active level across page reloads of the same browser tab. */
	export const StorageKey = 'outsystems-datagrid-log-level';
}
