// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace OSFramework.DataGrid.Helper {
	export function IsGridReady(gridID: string): boolean {
		try {
			// Not raising the error: a grid that does not exist yet is a normal case here and must not be logged as one.
			const grid = OutSystems.GridAPI.GridManager.GetGridById(gridID, false);
			return grid !== undefined && grid.isReady;
		} catch {
			return false;
		}
	}
}
