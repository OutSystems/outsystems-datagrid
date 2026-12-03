// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace OSFramework.DataGrid.Logging {
	/**
	 * Something that can describe its own configuration for the troubleshooting log.
	 *
	 * @export
	 * @interface ILogConfigSource
	 */
	export interface ILogConfigSource {
		/**
		 * Gets the configuration to log. It must be plain data that can be turned into JSON and must never
		 * include the data shown by the grid (rows or cell values).
		 *
		 * @returns {*}  {object}
		 * @memberof ILogConfigSource
		 */
		getLogConfig(): object;
	}
}
