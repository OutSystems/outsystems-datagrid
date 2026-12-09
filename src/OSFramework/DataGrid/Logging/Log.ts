/// <reference path="ConfigCollector.ts" />
/// <reference path="Logger.ts" />

// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace OSFramework.DataGrid.Logging {
	/**
	 * The single logger shared by every Grid on the page.
	 */
	export const Log = new Logger(new LogBuffer(LogConstants.DefaultCapacity));

	/**
	 * Records the configuration of the grids on the page when asked for.
	 */
	export const Collector = new ConfigCollector(Log);
}
