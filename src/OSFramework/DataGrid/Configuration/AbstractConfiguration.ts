// eslint-disable-next-line @typescript-eslint/no-unused-vars
namespace OSFramework.DataGrid.Configuration {
	export abstract class AbstractConfiguration<ProviderConfigType> implements IConfiguration<ProviderConfigType> {
		constructor(config: DataGrid.Types.IConfiguration) {
			for (const key in config) {
				// Skip keys that would tamper with the configuration's prototype chain (prototype pollution),
				// or shadow the hasOwnProperty method that changeProperty relies on. JSON.parse creates an own
				// __proto__ key, and assigning it through this[key] runs the setter that replaces the prototype.
				if (
					key === '__proto__' ||
					key === 'constructor' ||
					key === 'prototype' ||
					key === 'hasOwnProperty'
				) {
					continue;
				}
				if (config[key] !== undefined) this[key] = config[key];
			}
		}
		public abstract getProviderConfig(): DataGrid.Types.IProviderConfiguration<ProviderConfigType>;
	}
}
