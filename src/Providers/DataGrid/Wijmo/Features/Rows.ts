// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace Providers.DataGrid.Wijmo.Feature {
	export class GridInsertRowAction extends wijmo.undo.UndoableAction {
		private readonly _grid: Grid.IGridWijmo;

		constructor(
			grid: Grid.IGridWijmo,
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			undoableItems: { datasourceIdx: number; items: any[] }
		) {
			super(grid.provider);
			this._grid = grid;
			this._oldState = { action: 'remove', ...undoableItems };
			this._newState = undoableItems;
			const collectionView = grid.provider.itemsSource;

			OSFramework.DataGrid.Helper.BatchArray(undoableItems.items, (chunk) =>
				collectionView.itemsAdded.push(...chunk)
			);
		}

		public applyState(state: { action?: string; datasourceIdx?: number; items?: unknown[] }): void {
			const collectionView = this._target.itemsSource as wijmo.collections.CollectionView;
			if (collectionView) {
				if (state.action === 'remove') {
					//undo
					collectionView.sourceCollection.splice(state.datasourceIdx, state.items.length);

					// our index is the existing itemsAdded length minus state.items.
					// so if want to remove 3 items and we have 12 in itemsAdded.
					// we want to remove the last 3, so our starting index is 12 (itemsAdded.length) - 3 (state.items.length)
					// which is 9.
					const startingIndex = collectionView.itemsAdded.length - state.items.length;

					collectionView.trackChanges && collectionView.itemsAdded.splice(startingIndex, state.items.length);
				} else {
					//redo
					collectionView.sourceCollection.splice(state.datasourceIdx, 0, ...state.items);
					collectionView.trackChanges && collectionView.itemsAdded.push(...state.items);
				}
				collectionView.refresh();
				collectionView.moveCurrentToPosition(state.datasourceIdx);
				this._target.focus();

				if (this._grid.gridEvents.hasHandlers(OSFramework.DataGrid.Event.Grid.GridEventType.OnDataChange)) {
					const dataChanges = new OSFramework.DataGrid.OSStructure.DataChanges();
					dataChanges.changedRows = state.items;
					dataChanges.totalRows = this._grid.features.pagination.rowTotal;
					this._grid.gridEvents.trigger(
						OSFramework.DataGrid.Event.Grid.GridEventType.OnDataChange,
						this._grid,
						dataChanges
					);
				}
			}
		}
	}

	export class GridRemoveRowAction extends wijmo.undo.UndoableAction {
		private readonly _grid: Grid.IGridWijmo;

		constructor(
			grid: Grid.IGridWijmo,
			// eslint-disable-next-line
			undoableItems: any
		) {
			super(grid.provider);
			this._grid = grid;
			this._oldState = { action: 'insert', items: [...undoableItems] };
			this._newState = undoableItems;
		}

		/** Method to redo the operation */
		private _addItemToCollectionView(
			collectionView: wijmo.collections.CollectionView,
			item: { datasourceIdx: number; item: unknown }
		) {
			// Let's remove the item from the collectionView, as it was added before.
			collectionView.sourceCollection.splice(item.datasourceIdx, 1);
			if (collectionView.trackChanges && collectionView.itemsRemoved.indexOf(item.item) === -1) {
				collectionView.itemsRemoved.push(item.item);
			}
		}

		/** Method to undo the operation */
		private _removeItemFromCollectionView(
			collectionView: wijmo.collections.CollectionView,
			item: { datasourceIdx: number; item: unknown }
		) {
			// Let's add the item back to the collectionView, as it was removed before.
			collectionView.sourceCollection.splice(item.datasourceIdx, 0, item.item);
			// If the row existed before, we need to remove it from the itemsRemoved list.
			// When the row is added and then removed, it does not go to the itemsRemoved list.
			if (collectionView.trackChanges && collectionView.itemsRemoved.indexOf(item.item) > -1) {
				collectionView.itemsRemoved.remove(item.item);
			}
		}
		// eslint-disable-next-line
		public applyState(state: any): void {
			const collectionView = this._target.itemsSource;
			if (collectionView) {
				if (state.action === 'insert') {
					//undo
					state.items
						.sort((a, b) => a.datasourceIdx - b.datasourceIdx)
						.forEach((item) => {
							this._removeItemFromCollectionView(collectionView, item);
						});
				} else {
					//redo
					state.forEach((item) => {
						this._addItemToCollectionView(collectionView, item);
					});
				}
				collectionView.refresh();
				collectionView.moveCurrentToPosition(collectionView.currentPosition);
				this._target.focus();

				if (this._grid.gridEvents.hasHandlers(OSFramework.DataGrid.Event.Grid.GridEventType.OnDataChange)) {
					const dataChanges = new OSFramework.DataGrid.OSStructure.DataChanges();
					dataChanges.changedRows = state.items ?? state.map((state) => state.item);
					dataChanges.totalRows = this._grid.features.pagination.rowTotal;
					this._grid.gridEvents.trigger(
						OSFramework.DataGrid.Event.Grid.GridEventType.OnDataChange,
						this._grid,
						dataChanges
					);
				}
			}
		}
	}

	export class Rows implements OSFramework.DataGrid.Interface.IBuilder, OSFramework.DataGrid.Feature.IRows {
		private readonly _grid: Grid.IGridWijmo;

		/** This is going to be used as a label for the css classes saved on the metadata of the Row */
		private readonly _internalLabel = OSFramework.DataGrid.Enum.RowMetadata.RowCss;

		private readonly _metadata: OSFramework.DataGrid.Interface.IRowMetadata;

		constructor(grid: Grid.IGridWijmo) {
			this._grid = grid;
			this._metadata = this._grid.rowMetadata;
		}

		/**
		 * Getter that checks if it is possible to add or remove rows from the grid.
		 * This is true when the grid is not sorted, grouped or filtered.
		 */
		private get _canAddRemoveRows(): boolean {
			return (
				!this._grid.features.sort.isGridSorted &&
				!this._grid.features.groupPanel.isGridGrouped &&
				!this._grid.features.filter.isGridFiltered
			);
		}

		/**
		 * Check if it is possible to add/remove rows to the grid.
		 * @returns Boolean indicating if it is possible to add rows to the grid.
		 */
		private _canAddRows(): boolean {
			return this._canAddRemoveRows;
		}

		/**
		 * Check if it is possible to remove rows from the grid.
		 * @returns Boolean indicating if it is possible to remove rows from the grid.
		 */
		private _canRemoveRows(): boolean {
			return this._canAddRemoveRows;
		}

		/**
		 * Handler for the formatItems event
		 */
		private _formatItems(grid: wijmo.grid.FlexGrid, e: wijmo.grid.FormatItemEventArgs) {
			if (e.panel.cellType === wijmo.grid.CellType.Cell && this.getMetadata(e.row).cssClass.size > 0) {
				for (const cssClass of this.getMetadata(e.row).cssClass.keys()) {
					wijmo.addClass(e.cell, cssClass);
				}
			}
		}

		/**
		 * Get the data item from a specific row.
		 */
		private _getDataItemFromRow(rowNumber: number) {
			return this._grid.isSingleEntity
				? OSFramework.DataGrid.Helper.Flatten(this._grid.provider.rows[rowNumber]?.dataItem)
				: this._grid.provider.rows[rowNumber].dataItem;
		}

		/**
		 * Get all the rows from the grid, including rows from other pages.
		 * @returns Sum of rows from all the pages from the grid.
		 */
		private _getRowsCount(): number {
			return this._grid.features.pagination.rowTotal;
		}

		/**
		 * Get the index of the row from the top of the current selection.
		 * @returns Index of the top row from the current selection.
		 */
		private _getTopRow(): number {
			const topRow = Math.min(
				...this._grid.features.selection.getAllSelections().map((cellRange) => cellRange.topRowIndex)
			);
			// Consider the topRow 0 if there is no selection.
			return topRow === Infinity ? 0 : topRow;
		}

		/**
		 * Validates if it is possible to add new rows to the grid.
		 */
		private _validateAddNewRow(rowsAmount: number, topRowIndex: number): void {
			if (!this._canAddRows()) {
				OSFramework.DataGrid.Logging.Log.error(
					'Rows',
					this._grid,
					`Blocked by an active filter, group or sort (rowsAmount: ${rowsAmount}, topRowIndex: ${topRowIndex})`
				);
				throw new Error(OSFramework.DataGrid.Enum.ErrorMessages.AddRowWithActiveFilterOrSort);
			}

			if (rowsAmount < 1) {
				OSFramework.DataGrid.Logging.Log.error(
					'Rows',
					this._grid,
					`Add rows lower than 1 (rowsAmount: ${rowsAmount}, topRowIndex: ${topRowIndex})`
				);
				throw new Error(OSFramework.DataGrid.Enum.ErrorMessages.AddRowLowerThanOne);
			}

			// in client side validates if the amount of new rows exceeds in the current page
			if (
				this._grid.features.pagination.pageSize > 0 &&
				rowsAmount + topRowIndex > this._grid.features.pagination.pageSize
			) {
				OSFramework.DataGrid.Logging.Log.error(
					'Rows',
					this._grid,
					`Add rows exceeds the visible page (rowsAmount: ${rowsAmount}, topRowIndex: ${topRowIndex}, pageSize: ${this._grid.features.pagination.pageSize})`
				);
				throw new Error(OSFramework.DataGrid.Enum.ErrorMessages.AddRowExceedingPageSize);
			}

			// on serverSideGrids we don't have control of pageSize,
			// therefore we only want this validation on client side grids.
			if (this._grid.features.pagination.pageSize > 0 && rowsAmount > this._grid.features.pagination.pageSize) {
				OSFramework.DataGrid.Logging.Log.error(
					'Rows',
					this._grid,
					`Add rows greater than the page size (rowsAmount: ${rowsAmount}, topRowIndex: ${topRowIndex}, pageSize: ${this._grid.features.pagination.pageSize})`
				);
				throw new Error(OSFramework.DataGrid.Enum.ErrorMessages.AddRowGreaterThanPageSize);
			}
		}

		/**
		 * Add a CSS class to a specific row from the grid.
		 * @param rowNumber Number of the row in which the class is going to be added.
		 * @param className CSS class to add to the row.
		 */
		public addClass(rowNumber: number, className: string, refresh: boolean, binding: string): void {
			this.getMetadata(rowNumber).addClass(className, binding);
			if (refresh) {
				this._grid.provider.invalidate(); //Mark to be refreshed
			}
		}

		/**
		 * Add a new row to the grid with all cells empty.
		 * @returns Array containing the indices of the newly added rows.
		 */
		public addNewRows(rowsAmount: number): number[] {
			const providerGrid = this._grid.provider;
			const topRowIndex = this._getTopRow();

			this._validateAddNewRow(rowsAmount, topRowIndex);
			// The datasource index of the selection's top row. Requires the page index and the page size.
			let dsTopRowIndex = topRowIndex + this._grid.features.pagination.rowStart - 1;
			// we don't want negative indices.
			dsTopRowIndex = dsTopRowIndex > 0 ? dsTopRowIndex : 0;
			// Consider the quantity of rowsAmount if it has a value greater than 1 if there is no selection.
			const quantity =
				rowsAmount > 1
					? rowsAmount
					: // Consider the quantity 1 if there is no selection.
						this._grid.features.selection.getSelectedRowsCountByCellRange() || 1;
			const expectedRowCount = this._getRowsCount() + quantity;
			//Take the selection off the grid so it is possible to add rows when a cell is in edit mode
			providerGrid.select(-1, -1);
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			let items = Array.from({ length: quantity }, () => ({}));

			providerGrid.focus(); // In case of Undo action, the user will not need to click on the grid to undo.

			this._grid.dataSource.addRow(dsTopRowIndex, items);

			const addedRowsNumber = [];

			// Trigger the event of adding the new row that will add the dirty mark to the added row
			for (let index = 0; index < quantity; index++) {
				this._grid.addedRows.trigger(topRowIndex + index);
				addedRowsNumber.push(topRowIndex + index);
			}
			// Makes sure the first cell from the recently added top row is selected.
			this._grid.features.selection.selectAndFocusFirstCell(topRowIndex);

			// Take care of the undoable action Add new rows.
			// The new created row data must be retrieved from the source collection to be added to add items list
			items = this._grid.provider.collectionView.sourceCollection.slice(dsTopRowIndex, dsTopRowIndex + quantity);
			const undoableItems = { datasourceIdx: dsTopRowIndex, items };
			this._grid.features.undoStack.pushAction(new GridInsertRowAction(this._grid, undoableItems));

			// Make sure the count of rows is correct after adding rows.
			if (this._getRowsCount() === expectedRowCount) {
				if (this._grid.gridEvents.hasHandlers(OSFramework.DataGrid.Event.Grid.GridEventType.OnDataChange)) {
					const dataChanges = new OSFramework.DataGrid.OSStructure.DataChanges();

					dataChanges.changedRows = items;
					dataChanges.totalRows = this._getRowsCount();

					this._grid.gridEvents.trigger(
						OSFramework.DataGrid.Event.Grid.GridEventType.OnDataChange,
						this._grid,
						dataChanges
					);
				}
			} else {
				OSFramework.DataGrid.Logging.Log.error(
					'Rows',
					this._grid,
					`Add rows failed (rowsAmount: ${rowsAmount})`
				);
				throw new Error(OSFramework.DataGrid.Enum.ErrorMessages.AddRowErrorMessage);
			}
			return addedRowsNumber;
		}

		/**
		 * Builds the rows feature.
		 *
		 * @memberof Rows
		 */
		public build(): void {
			this._grid.provider.formatItem.addHandler(this._formatItems.bind(this));
		}

		/**
		 * Clears all the cssClass metadata associated to the rows.
		 *
		 * @memberof Rows
		 */
		public clear(): void {
			this._metadata.clearProperty(this._internalLabel);
			this._grid.provider.invalidate(); //Mark to be refreshed
		}

		/**
		 * Gets the metadata associated to the cssClasses for a specific row.
		 * @param rowNumber Number of the row to check if there is any metadata associated to the cssClasses.
		 * @returns CssClass of the row specified.
		 */
		public getMetadata(rowNumber: number): OSFramework.DataGrid.Feature.Auxiliar.RowStyleInfo {
			if (!this.hasMetadata(rowNumber))
				this._metadata.setMetadataByRowNumber(
					rowNumber,
					this._internalLabel,
					new OSFramework.DataGrid.Feature.Auxiliar.RowStyleInfo()
				);

			return this._metadata.getMetadataByRowNumber(
				rowNumber,
				this._internalLabel
			) as OSFramework.DataGrid.Feature.Auxiliar.RowStyleInfo;
		}

		/**
		 * Gets the data from a specific row.
		 *
		 * @param {number} rowNumber
		 * @return {*}  {unknown}
		 * @memberof Rows
		 */
		public getRowData(rowNumber: number): unknown {
			const row = this._getDataItemFromRow(rowNumber);

			if (!row) {
				OSFramework.DataGrid.Logging.Log.error('Rows', this._grid, `Row not found (rowNumber: ${rowNumber})`);
				throw new Error(OSFramework.DataGrid.Enum.ErrorMessages.Row_NotFound);
			}

			return OSFramework.DataGrid.Helper.Omit(row, OSFramework.DataGrid.Enum.RowMetadata.Key); // we must remove our metadata from returned object;
		}

		/**
		 * Indicates if a specific row has any metadata associated to the cssClasses.
		 * @param rowNumber Number of the row to check if there is any metadata associated to the cssClasses.
		 * @returns Boolean that indicates whether a specific row has metadata associated to the cssClasses.
		 */
		public hasMetadata(rowNumber: number): boolean {
			return this._metadata.hasOwnPropertyByRowNumber(rowNumber, this._internalLabel);
		}

		/**
		 * Remove all CSS classes from a specific row on the grid.
		 * @param rowNumber Number of the row in which the class is going to be removed.
		 */
		public removeAllClasses(rowNumber: number): void {
			const row = this.getMetadata(rowNumber);

			if (!row) {
				OSFramework.DataGrid.Logging.Log.error('Rows', this._grid, `Row not found (rowNumber: ${rowNumber})`);
				throw new Error(OSFramework.DataGrid.Enum.ErrorMessages.Row_NotFound);
			}

			row.removeAllClasses();
			this._grid.provider.invalidate(); //Mark to be refreshed
		}

		/**
		 * Remove a CSS class from a specific row on the grid.
		 * @param rowNumber Number of the row in which all CSS classes are going to be removed.
		 * @param className CSS class to remove from the row.
		 */
		public removeClass(rowNumber: number, className: string, refresh = false, binding = ''): void {
			const row = this.getMetadata(rowNumber);
			if (!row) {
				OSFramework.DataGrid.Logging.Log.error('Rows', this._grid, `Row not found (rowNumber: ${rowNumber})`);
				throw new Error(OSFramework.DataGrid.Enum.ErrorMessages.Row_NotFound);
			}
			row.removeClass(className, binding);
			if (refresh) {
				this._grid.provider.invalidate(); //Mark to be refreshed
			}
		}

		/**
		 * Remove rows from the grid.
		 * @param rowNumbersList List of row numbers to be deleted.
		 * @param rowKeysList List of row keys to be deleted, if rowNumberList is empty
		 */
		public removeRowsByNumberOrKey(rowNumbersList: Array<number>, rowKeysList: Array<string>): void {
			// This is necessary because we are using the sourceCollection to delete the rows
			// The sourceCollection has the list of all rows unsorted and unfiltered
			if (!this._canRemoveRows()) {
				OSFramework.DataGrid.Logging.Log.error(
					'Rows',
					this._grid,
					`Blocked by an active filter, group or sort (rowNumbers: ${rowNumbersList.length}, rowKeys: ${rowKeysList.length})`
				);
				throw new Error(OSFramework.DataGrid.Enum.ErrorMessages.AddRowWithActiveFilterOrSort);
			}

			const providerGrid = this._grid.provider;
			const dataSource = providerGrid.itemsSource;
			const rowsList = rowNumbersList.length > 0 ? rowNumbersList : rowKeysList;

			if (rowsList.length <= 0) {
				OSFramework.DataGrid.Logging.Log.error(
					'Rows',
					this._grid,
					`Empty rows list (rowNumbers: ${rowNumbersList.length}, rowKeys: ${rowKeysList.length})`
				);
				throw new Error(OSFramework.DataGrid.Enum.ErrorMessages.Row_EmptyList);
			}

			// In case of Undo action, the user will not need to click on the grid to undo.
			providerGrid.focus();

			const deletedRowsList = [];
			const undoableItems = [];
			const expectedRowCount = this._getRowsCount() - rowsList.length;

			dataSource.deferUpdate(() => {
				rowsList.forEach((row) => {
					const rowIndex = typeof row === 'number' ? row : this._grid.rowMetadata.getRowIndexByKey(row);

					if (rowIndex < 0 || !dataSource.sourceCollection[rowIndex]) {
						OSFramework.DataGrid.Logging.Log.error('Rows', this._grid, 'Row not found', () =>
							OSFramework.DataGrid.Logging.Log.isEnabled(OSFramework.DataGrid.Logging.LogLevel.Debug)
								? { row }
								: undefined
						);
						throw new Error(`Row '${row}' not found.`);
					}

					const undoableItem = {
						datasourceIdx: rowIndex,
						item: dataSource.sourceCollection[rowIndex],
					};

					undoableItems.push(undoableItem);
					deletedRowsList.push(dataSource.sourceCollection[rowIndex]);

					this._grid.features.validationMark.setRowStatusByNumber(rowIndex, true);

					this._grid.features.undoStack.pushAction(new GridRemoveRowAction(this._grid, undoableItems));
				});
				// Rows have to be removed separately
				deletedRowsList.forEach((deletedRow) => {
					dataSource.remove(deletedRow);
				});
			});

			// Make sure the count of rows is correct after removing rows.
			if (this._getRowsCount() === expectedRowCount) {
				if (this._grid.gridEvents.hasHandlers(OSFramework.DataGrid.Event.Grid.GridEventType.OnDataChange)) {
					const dataChanges = new OSFramework.DataGrid.OSStructure.DataChanges();

					dataChanges.changedRows = deletedRowsList;
					dataChanges.totalRows = this._getRowsCount();

					this._grid.gridEvents.trigger(
						OSFramework.DataGrid.Event.Grid.GridEventType.OnDataChange,
						this._grid,
						dataChanges
					);
				}
			} else {
				OSFramework.DataGrid.Logging.Log.error(
					'Rows',
					this._grid,
					`Remove rows failed (rowNumbers: ${rowNumbersList.length}, rowKeys: ${rowKeysList.length})`
				);
				throw new Error(OSFramework.DataGrid.Enum.ErrorMessages.RemoveRowErrorMessage);
			}
		}

		/**
		 * Remove all selected rows from the grid.
		 * @returns ReturnMessage containing the resulting code from the removing rows and the error message in case of failure.
		 */
		public removeSelectedRows(): void {
			// This is necessary due to wijmo limitations
			if (!this._canRemoveRows()) {
				OSFramework.DataGrid.Logging.Log.error(
					'Rows',
					this._grid,
					'Blocked by an active filter, group or sort'
				);
				throw new Error(OSFramework.DataGrid.Enum.ErrorMessages.AddRowWithActiveFilterOrSort);
			}
			//This will avoid the same row being selected multiple times
			this._grid.features.selection.equalizeSelection();

			const providerGrid = this._grid.provider;
			const dataSource = providerGrid.itemsSource;
			const expectedRowCount =
				this._getRowsCount() - this._grid.features.selection.getSelectedRowsCountByCellRange();
			const selRanges = (this._grid.features.selection as IProviderSelection).getProviderAllSelections();

			// In case of Undo action, the user will not need to click on the grid to undo.
			providerGrid.focus();

			const deletedRowsList = [];
			const undoableItems = [];

			dataSource.deferUpdate(() => {
				selRanges.forEach((range) => {
					for (let row = range.bottomRow; row >= range.topRow; row--) {
						const undoableItem = {
							datasourceIdx: row,
							item: providerGrid.rows[row].dataItem,
						};
						undoableItems.push(undoableItem);

						deletedRowsList.push(providerGrid.rows[row].dataItem);
						// Remove the data item from the editable collection view.
						dataSource.remove(providerGrid.rows[row].dataItem);
						// Removed rows should be valid
						this._grid.features.validationMark.setRowStatus(row, true);
					}
					this._grid.features.undoStack.pushAction(new GridRemoveRowAction(this._grid, undoableItems));
				});
			});

			// Resets the selection after removing rows.
			this._grid.features.selection.selectAndFocusFirstCell();

			// Make sure the count of rows is correct after removing rows.
			if (this._getRowsCount() === expectedRowCount) {
				if (this._grid.gridEvents.hasHandlers(OSFramework.DataGrid.Event.Grid.GridEventType.OnDataChange)) {
					const dataChanges = new OSFramework.DataGrid.OSStructure.DataChanges();

					dataChanges.changedRows = deletedRowsList;
					dataChanges.totalRows = this._getRowsCount();

					this._grid.gridEvents.trigger(
						OSFramework.DataGrid.Event.Grid.GridEventType.OnDataChange,
						this._grid,
						dataChanges
					);
				}
			}
		}
	}
}
