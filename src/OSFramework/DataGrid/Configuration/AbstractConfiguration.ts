// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace OSFramework.DataGrid.Configuration {
	export abstract class AbstractConfiguration<ProviderConfigType> implements IConfiguration<ProviderConfigType> {
		/**
		 * Configuration keys that are never copied: they would tamper with the configuration's prototype chain
		 * (prototype pollution), or shadow the hasOwnProperty method that changeProperty relies on. JSON.parse
		 * creates an own __proto__ key, and assigning it through this[key] runs the setter that replaces the prototype.
		 * Keep this list in sync with OutSystems Maps and OutSystems UI.
		 */
		private static readonly _unsafeConfigKeys: readonly string[] = [
			'__proto__',
			'constructor',
			'prototype',
			'hasOwnProperty',
		];

		constructor(config: DataGrid.Types.IConfiguration) {
			for (const key in config) {
				if (AbstractConfiguration._isUnsafeConfigKey(key)) {
					continue;
				}
				if (config[key] !== undefined) this[key] = config[key];
			}
		}

		/**
		 * Checks if a configuration key must be skipped when copying the configuration.
		 *
		 * @param key Name of the configuration property
		 */
		private static _isUnsafeConfigKey(key: string): boolean {
			return AbstractConfiguration._unsafeConfigKeys.includes(key);
		}

		public abstract getProviderConfig(): DataGrid.Types.IProviderConfiguration<ProviderConfigType>;
	}
}
