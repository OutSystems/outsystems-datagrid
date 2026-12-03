namespace OutSystems.GridAPI.Cells {
	/**
	 * Responsible for defining a specific cell as valid/invalid and showing an error message to the user when the content of that same cell is invalid.
	 *
	 * @export
	 * @param {string} gridID ID of the Grid.
	 * @param {number} rowIndex Index of the row that contains the cell to be validated.
	 * @param {string} columnID ID of the Column block in which the action of validation should be triggered.
	 * @param {boolean} isValid State to which the cell should get validated (valid/invalid).
	 * @param {string} errorMessage Message that the cell should show on a tooltip in case of an invalid state.
	 */
	export function SetValidationStatus(
		gridID: string,
		rowIndex: number,
		columnID: string,
		isValid: boolean,
		errorMessage: string
	): string {
		Performance.SetMark('Cells.setValidationStatus');
		OSFramework.DataGrid.Logging.Log.apiCall('GridAPI.Cells', gridID, 'SetValidationStatus', () => ({
			rowIndex,
			columnID,
			isValid,
			errorMessage,
		}));

		const result = Auxiliary.CreateApiResponse({
			gridID,
			errorCode: OSFramework.DataGrid.Enum.ErrorCodes.API_FailedSetValidationStatus,
			callback: () => {
				GridManager.GetGridById(gridID).features.validationMark.setCellStatus(
					rowIndex,
					columnID,
					isValid,
					errorMessage
				);
			},
		});

		Performance.SetMark('Cells.setValidationStatus-end');
		Performance.GetMeasure(
			'@datagrid-Cells.setValidationStatus',
			'Cells.setValidationStatus',
			'Cells.setValidationStatus-end'
		);

		return result;
	}

	/**
	 * Responsible for running the actions that are in charge of the validation for a cell.
	 *
	 * @param {string} gridID ID of the Grid.
	 * @param {number} rowIndex Index of the row that contains the cells to be validated.
	 * @param {string} columnID ID of the Column block in which the action of validation should be triggered.
	 * @param {boolean} [triggerOnCellValueChange=true] Boolean that represents if we want to trigger the on value change event or not
	 */
	export function ValidateCell(
		gridID: string,
		rowIndex: number,
		columnID: string,
		triggerOnCellValueChange = true
	): void {
		Performance.SetMark('Cells.validateCell');
		OSFramework.DataGrid.Logging.Log.apiCall('GridAPI.Cells', gridID, 'ValidateCell', () => ({
			rowIndex,
			columnID,
			triggerOnCellValueChange,
		}));

		const grid = GridManager.GetGridById(gridID);
		const column = grid.getColumn(columnID);
		if (column === undefined) return;
		grid.features.validationMark.validateCell(rowIndex, column, triggerOnCellValueChange);
		Performance.SetMark('Cells.validateCell-end');
		Performance.GetMeasure('@datagrid-Cells.validateCell', 'Cells.validateCell', 'Cells.validateCell-end');
	}

	/**
	 * Responsible for running the actions that are in charge of the validation per each column.
	 * Those actions might be included in the OnCellValueChange handler or in case the isMandatory column configuration is set.
	 *
	 * @param {string} gridID ID of the Grid.
	 * @param {number} rowIndex Index of the row that contains the cells to be validated.
	 */
	export function ValidateRow(gridID: string, rowIndex: number): string {
		Performance.SetMark('Cells.validateRow');
		OSFramework.DataGrid.Logging.Log.apiCall('GridAPI.Cells', gridID, 'ValidateRow', () => ({ rowIndex }));

		const result = Auxiliary.CreateApiResponse({
			gridID,
			errorCode: OSFramework.DataGrid.Enum.ErrorCodes.API_FailedApplyRowValidation,
			callback: () => {
				GridManager.GetGridById(gridID).features.validationMark.validateRow(rowIndex);
			},
		});

		Performance.SetMark('Cells.validateRow-end');
		Performance.GetMeasure('@datagrid-Cells.validateRow', 'Cells.validateRow', 'Cells.validateRow-end');

		return result;
	}
	/**
	 * Responsible for updating a specific cell -
	 * This is needed in a case we wnat to update another column cell, for example when a cell content is denpendent on another.
	 *
	 * @param {string} gridID ID of the Grid.
	 * @param {number} rowIndex Index of the row that contains the cells to be validated.
	 * @param {string} columnID ID of the Column block in which the cell should be updated.
	 * @param {*} value New value to settled on the cell.
	 * @param {boolean} [showDirtyMark=true] Boolean that represents if the action should also show a dirty mark.
	 * @param {boolean} [triggerOnCellValueChange=true] Boolean that represents if we want to trigger the on value change event or not
	 * @param {boolean} [valueIsKey=false] Boolean that represents if the value is already a key value of dataMap
	 */
	export function SetCellData(
		gridID: string,
		rowIndex: number,
		columnID: string,
		// eslint-disable-next-line
		value: any,
		showDirtyMark = true,
		triggerOnCellValueChange = true,
		valueIsKey = false
	): string {
		Performance.SetMark('Cells.setCellData');
		OSFramework.DataGrid.Logging.Log.apiCall('GridAPI.Cells', gridID, 'SetCellData', () => ({
			rowIndex,
			columnID,
			value,
			showDirtyMark,
			triggerOnCellValueChange,
			valueIsKey,
		}));

		const result = Auxiliary.CreateApiResponse({
			gridID,
			errorCode: OSFramework.DataGrid.Enum.ErrorCodes.API_FailedSetCellData,
			callback: () => {
				const grid = GridManager.GetGridById(gridID);
				const column = grid.getColumn(columnID);

				if (column === undefined) {
					OSFramework.DataGrid.Logging.Log.error(
						'GridAPI.Cells',
						null,
						`Column not found (columnID: ${columnID}, gridID: ${gridID})`
					);
					throw new Error(OSFramework.DataGrid.Enum.ErrorMessages.Column_NotFound);
				}

				if (showDirtyMark) {
					grid.features.dirtyMark.saveOriginalValue(rowIndex, column.uniqueId ?? column.config.binding);
				}
				grid.features.cellData.setCellData(rowIndex, column, value, valueIsKey);
				grid.features.validationMark.validateCell(rowIndex, column, triggerOnCellValueChange);
			},
		});

		Performance.SetMark('Cells.setCellData-end');
		Performance.GetMeasure('@datagrid-Cells.setCellData', 'Cells.setCellData', 'Cells.setCellData-end');
		return result;
	}
}

/**
 * Namespace responsible for all API methods associated to the cells of the Data Grid.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace GridAPI.Cells {
	/**
	 * Responsible for defining a specific cell as valid/invalid and showing an error message to the user when the content of that same cell is invalid.
	 *
	 * @export
	 * @param {string} gridID ID of the Grid.
	 * @param {number} rowIndex Index of the row that contains the cell to be validated.
	 * @param {string} columnID ID of the Column block in which the action of validation should be triggered.
	 * @param {boolean} isValid State to which the cell should get validated (valid/invalid).
	 * @param {string} errorMessage Message that the cell should show on a tooltip in case of an invalid state.
	 */
	export function SetValidationStatus(
		gridID: string,
		rowIndex: number,
		columnID: string,
		isValid: boolean,
		errorMessage: string
	): string {
		OSFramework.DataGrid.Logging.Log.warn(
			'Deprecation',
			'#API#',
			`${OSFramework.DataGrid.Logging.LogConstants.DeprecationMessage} 'OutSystems.GridAPI.Cells.SetValidationStatus()'`
		);
		return OutSystems.GridAPI.Cells.SetValidationStatus(gridID, rowIndex, columnID, isValid, errorMessage);
	}

	/**
	 * Responsible for running the actions that are in charge of the validation for a cell.
	 *
	 * @param {string} gridID ID of the Grid.
	 * @param {number} rowIndex Index of the row that contains the cells to be validated.
	 * @param {string} columnID ID of the Column block in which the action of validation should be triggered.
	 * @param {boolean} [triggerOnCellValueChange=true] Boolean that represents if we want to trigger the on value change event or not
	 */
	export function ValidateCell(
		gridID: string,
		rowIndex: number,
		columnID: string,
		triggerOnCellValueChange = true
	): void {
		OSFramework.DataGrid.Logging.Log.warn(
			'Deprecation',
			'#API#',
			`${OSFramework.DataGrid.Logging.LogConstants.DeprecationMessage} 'OutSystems.GridAPI.Cells.ValidateCell()'`
		);
		return OutSystems.GridAPI.Cells.ValidateCell(gridID, rowIndex, columnID, triggerOnCellValueChange);
	}

	/**
	 * Responsible for running the actions that are in charge of the validation per each column.
	 * Those actions might be included in the OnCellValueChange handler or in case the isMandatory column configuration is set.
	 *
	 * @param {string} gridID ID of the Grid.
	 * @param {number} rowIndex Index of the row that contains the cells to be validated.
	 */
	export function ValidateRow(gridID: string, rowIndex: number): string {
		OSFramework.DataGrid.Logging.Log.warn(
			'Deprecation',
			'#API#',
			`${OSFramework.DataGrid.Logging.LogConstants.DeprecationMessage} 'OutSystems.GridAPI.Cells.ValidateRow()'`
		);
		return OutSystems.GridAPI.Cells.ValidateRow(gridID, rowIndex);
	}
	/**
	 * Responsible for updating a specific cell -
	 * This is needed in a case we wnat to update another column cell, for example when a cell content is denpendent on another.
	 *
	 * @param {string} gridID ID of the Grid.
	 * @param {number} rowIndex Index of the row that contains the cells to be validated.
	 * @param {string} columnID ID of the Column block in which the cell should be updated.
	 * @param {*} value New value to settled on the cell.
	 * @param {boolean} [showDirtyMark=true] Boolean that represents if the action should also show a dirty mark.
	 * @param {boolean} [triggerOnCellValueChange=true] Boolean that represents if we want to trigger the on value change event or not
	 */
	export function SetCellData(
		gridID: string,
		rowIndex: number,
		columnID: string,
		// eslint-disable-next-line
		value: any,
		showDirtyMark = true,
		triggerOnCellValueChange = true
	): string {
		OSFramework.DataGrid.Logging.Log.warn(
			'Deprecation',
			'#API#',
			`${OSFramework.DataGrid.Logging.LogConstants.DeprecationMessage} 'OutSystems.GridAPI.Cells.SetCellData()'`
		);
		return OutSystems.GridAPI.Cells.SetCellData(
			gridID,
			rowIndex,
			columnID,
			value,
			showDirtyMark,
			triggerOnCellValueChange
		);
	}
}
