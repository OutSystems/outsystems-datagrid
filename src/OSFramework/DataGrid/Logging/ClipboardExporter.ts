// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace OSFramework.DataGrid.Logging {
	/**
	 * Copies text to the clipboard.
	 *
	 * @export
	 * @class ClipboardExporter
	 */
	export abstract class ClipboardExporter {
		/**
		 * Copies the text to the clipboard. The clipboard can be unavailable (page without HTTPS, document
		 * without focus, some webviews), in which case the text is printed in the console instead, unless the
		 * console must stay silent.
		 *
		 * @param {string} text Text to copy.
		 * @param {boolean} printOnFailure Whether the text can be printed in the console if the clipboard fails.
		 * @returns {*}  {Promise<boolean>} True if the text reached the clipboard, false if it did not.
		 * @memberof ClipboardExporter
		 */
		public static async copy(text: string, printOnFailure: boolean): Promise<boolean> {
			try {
				await navigator.clipboard.writeText(text);
				return true;
			} catch {
				if (printOnFailure) {
					console.log(text);
				}
				return false;
			}
		}
	}
}
