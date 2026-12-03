// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace OSFramework.DataGrid.Helper {
	export function IsGridReady(gridID: string): boolean {
		// Not raising the error: a grid that does not exist yet is a normal case.
		const grid = OutSystems.GridAPI.GridManager.GetGridById(gridID, false);
		// If the grid does not exist, it is not ready.
		return !!grid?.isReady;
	}
}
