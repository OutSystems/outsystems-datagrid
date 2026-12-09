/**
 * Namespace for all public methods to access and use the OutSystems Data Grid component.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace OutSystems.GridAPI {
	/**
	 * Function that returns the OutSystems DataGrid version value
	 *
	 * @export
	 * @return {*}  {string}
	 */
	export function GetVersion(): string {
		const version = OSFramework.DataGrid.Constants.OSDataGridVersion;
		OSFramework.DataGrid.Logging.Log.apiCall('GridAPI', '#ALL-GRIDS#', 'GetVersion', () => ({ version }));
		return version;
	}

	/**
	 * Function that returns the Wijmo FlexGrid version value
	 * @export
	 * @return {*}  {string}
	 */
	export function GetWijmoFlexGridVersion(): string {
		const version = OSFramework.DataGrid.Constants.WijmoFlexGridVersion;
		OSFramework.DataGrid.Logging.Log.apiCall('GridAPI', '#ALL-GRIDS#', 'GetWijmoFlexGridVersion', () => ({
			version,
		}));
		return version;
	}
}
