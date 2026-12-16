/**
 * Generates schemas/outsystems-data-grid.lowcode.json: the low-code surface of
 * the OutSystems Data Grid library (blocks, parameters, placeholders, events,
 * client actions, structures and static entities), plus the way each client
 * action maps to the JavaScript API. Agents should use these low-code elements
 * first and reach for the JavaScript API only for behaviour the library does
 * not offer out of the box.
 *
 * The low-code elements only exist inside the OutSystemsDataGrid module, so
 * the TypeScript sources cannot be used. Service Studio is the only reader:
 * scripts/export-lowcode-source.js exports the module through its MCP server
 * into a folder, and this script turns that folder into the file.
 *
 *   node scripts/generate-lowcode.js --source <dir>   write the file
 *   node scripts/generate-lowcode.js --validate       check the written file
 *
 * <dir> holds query.json (runQuery result), structures.txt (getStructures),
 * blocks/<Name>.txt and actions/<Name>.txt (Model API code of each element),
 * optionally sample/list.json and sample/<Node>.txt (Model API code of sample
 * screens and blocks), and export.json (the sample flows read), which the
 * exporter writes only when the export is complete. A folder without it, or
 * without a sample file for every node of those flows, is refused.
 *
 * Only PUBLIC elements are documented. The output is deterministic for a given
 * export: elements, parameters, enum values and examples (by flow, then name)
 * are sorted in code-unit order, LF line endings, no dates, keys or ids of the
 * module.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

// ---------------------------------------------------------------------------
// Product settings: the only part that differs between the library repos
// ---------------------------------------------------------------------------

const PRODUCT_TITLE = 'the OutSystems Data Grid';
const MODULE_NAME = 'OutSystemsDataGrid';
const OUT_FILE = path.join(ROOT, 'schemas', 'outsystems-data-grid.lowcode.json');
const API_FILE = path.join(ROOT, 'schemas', 'outsystems-data-grid.api.json');
// Key under which api.json lists the functions of a namespace.
const API_MEMBERS = 'methods';
const JS_API_PATTERN = /OutSystems\.GridAPI(?:\.\w+)+/g;

// Order in which an agent should reach for the elements.
const ESCALATION = [
	{ step: 1, use: 'block-parameters', what: 'Input parameters on the Grid block and on each column block' },
	{
		step: 2,
		use: 'optional-configs',
		what: 'The ...OptionalConfigs structures: OptionalConfigs on the Grid block, ColumnOptionalConfigs and the per-type structure (NumberOptionalConfigs, DateOptionalConfigs, ...) on column blocks, MenuItemOptionalConfigs on menu items',
	},
	{
		step: 3,
		use: 'additional-blocks',
		what: 'Column, ContextMenu, Accelerators and event blocks added to the screen',
	},
	{ step: 4, use: 'client-actions', what: 'Public client actions that read or change the grid at runtime' },
	{
		step: 5,
		use: 'javascript-api',
		what: 'OutSystems.GridAPI.* from a JavaScript node: only to extend behaviour the elements above do not offer',
	},
];

// Keys that neither the query nor the structures export can name. Each entry
// records how the name was obtained so a reader can judge it.
const TYPE_OVERRIDES = {
	'2UmDmepsh0WSfJ_D1JexCA*YjQe6xq8waZKahIvRfP15A': {
		type: 'List<NumberAggregateConditionalFormat>',
		source: 'verified in the Model API code of SetNumberAggregateConditionalFormatting',
	},
	'2UmDmepsh0WSfJ_D1JexCA*V0DejjDtIU2u1eHsZ158BA': {
		type: 'Object',
		source: 'the Model API prints NOT_IMPLEMENTED for it; named Object because ArrangeData.Data takes it ("use ToObject()") and the JavaScript handles (grid object, callback) are opaque',
	},
};

// Descriptions in the module that are wrong. The generated documentation uses
// the corrected text; remove an entry once the module itself is fixed.
const DESCRIPTION_OVERRIDES = {
	'OnCellClick/Event':
		'Fired when the end-user clicks a grid cell. Provides the grid, the column, the row number, the binding and the data of the row of the clicked cell.',
	'OnColumnPickerChange/Event':
		'Fired each time the end-user shows or hides a column in the Column Picker. Provides the binding of the column and whether it is now visible.',
};

const BLOCK_KIND_BY_FLOW = {
	Accelerators: 'additional-block',
	Columns: 'additional-block',
	ContextMenu: 'additional-block',
	Grid_Events: 'additional-block',
	Structures: 'main-block',
};

// Comments that Service Studio or the sample template put in every screen.
const NOTE_BOILERPLATE =
	/This action runs when the Screen is ready|This action will run before navigating|Get the data to be displayed|This action is necessary to convert|Return the fetched data|The data is required to be provided to the Data Grid in a JSON format/;

// ---------------------------------------------------------------------------
// Shared: everything below this line is identical in outsystems-charts,
// outsystems-datagrid and outsystems-maps. Change it in one repo and copy it
// to the other two (CONTRIBUTING.md, "Low-code surface").
// ---------------------------------------------------------------------------

const IDENTIFIER_SUFFIX = '.#IdentifierType';
const MAX_ACTION_DEPTH = 4;
// OptionalConfigs, XAxisOptionalConfigs, OptionalMapConfigs, DEPRECATED_...
const OPTIONAL_CONFIGS_TYPE = /Optional\w*Configs$/;
const INTERNAL_HOSTS = ['atlassian.net', 'slack.com', 'figma.com', 'dev.azure.com'];

const compareStrings = (a, b) => {
	if (a < b) {
		return -1;
	}
	return a > b ? 1 : 0;
};

const sortByName = (items) => [...items].sort((a, b) => compareStrings(a.name, b.name));

const cleanText = (text) => {
	if (text === null || text === undefined) {
		return undefined;
	}
	const clean = text
		.replaceAll('\r\n', '\n')
		.replace(/^[\sⓘ]+/u, '')
		.trim();
	return clean === '' ? undefined : clean;
};

// Same result as a JSON round trip (undefined fields dropped, undefined array
// items as null), without serialising twice.
const dropUndefined = (value) => {
	if (Array.isArray(value)) {
		return value.map((item) => (item === undefined ? null : dropUndefined(item)));
	}
	if (value !== null && typeof value === 'object') {
		return Object.fromEntries(
			Object.entries(value)
				.filter(([, item]) => item !== undefined)
				.map(([key, item]) => [key, dropUndefined(item)])
		);
	}
	return value;
};

const argValue = (flag) => {
	const index = process.argv.indexOf(flag);
	return index === -1 ? undefined : process.argv[index + 1];
};

// ---------------------------------------------------------------------------
// Reading the exported source folder
// ---------------------------------------------------------------------------

// MCP results come either as {"result": "<text>"} / {"queryResponse": "<json>"}
// or as plain text; accept all of them.
const unwrap = (raw) => {
	try {
		const outer = JSON.parse(raw);
		if (typeof outer.result === 'string') {
			return outer.result;
		}
		if (typeof outer.queryResponse === 'string') {
			return outer.queryResponse;
		}
	} catch {
		// not JSON: plain Model API code
	}
	return raw;
};

const readSource = (dir, relative) =>
	unwrap(fs.readFileSync(path.join(dir, relative), 'utf8')).replaceAll('\r\n', '\n');

const readOptional = (dir, relative) => {
	const file = path.join(dir, relative);
	return fs.existsSync(file) ? readSource(dir, relative) : undefined;
};

const unescapeCSharp = (literal) =>
	literal.replace(/\\(.)/g, (_, char) => {
		const map = { n: '\n', r: '\r', t: '\t' };
		return map[char] ?? char;
	});

// ---------------------------------------------------------------------------
// Type resolution
// ---------------------------------------------------------------------------

const encodeKey = (guid) => {
	const bytes = Buffer.from(guid.replaceAll('-', ''), 'hex');
	// .NET GUID byte order: the first three groups are little-endian.
	const swapped = Buffer.concat([
		Buffer.from(bytes.subarray(0, 4)).reverse(),
		Buffer.from(bytes.subarray(4, 6)).reverse(),
		Buffer.from(bytes.subarray(6, 8)).reverse(),
		bytes.subarray(8),
	]);
	return swapped.toString('base64').replaceAll('=', '').replaceAll('/', '_');
};

const renderExpression = (expression, structureVars) => {
	const builtin = /^eSpace\.(\w+)Type$/.exec(expression);
	if (builtin) {
		return builtin[1];
	}
	const list = /^eSpace\.GetOrCreateListType\((.+)\)$/.exec(expression);
	if (list) {
		const inner = renderExpression(list[1], structureVars);
		return inner === undefined ? undefined : `List<${inner}>`;
	}
	const identifier = /^(\w+)\.IdentifierType$/.exec(expression);
	if (identifier) {
		const entity = structureVars.get(identifier[1]);
		return entity === undefined ? undefined : `${entity}.Id`;
	}
	return structureVars.get(expression);
};

const DATA_TYPE_ASSIGNMENT = /^(\w+)\.DataType = (.+);$/;

// Reads Model API code line by line: the variables that name a structure (or
// entity), the variables that declare an item (an attribute or a parameter),
// and each type expression assigned to an item's DataType, reported through
// onDataType(itemName, expression, structureVars) in code order.
const readTypeDeclarations = (code, patterns, onDataType) => {
	const structureVars = new Map();
	const itemVars = new Map();
	for (const raw of code.split('\n')) {
		const line = raw.trim();
		const structure = patterns.structure.exec(line);
		const item = patterns.item.exec(line);
		const dataType = DATA_TYPE_ASSIGNMENT.exec(line);
		if (structure) {
			structureVars.set(structure[1], structure[2]);
		} else if (item) {
			itemVars.set(item[1], patterns.nameOf(item, structureVars));
		} else if (dataType && itemVars.has(dataType[1])) {
			onDataType(itemVars.get(dataType[1]), dataType[2], structureVars);
		}
	}
	return structureVars;
};

const addKeyName = (names, key, rendered, where) => {
	const known = names.get(key);
	if (known !== undefined && known !== rendered) {
		throw new Error(`Type key ${key} resolves to both ${known} and ${rendered} (${where})`);
	}
	names.set(key, rendered);
};

// Joins the structure attributes of the query (type as an opaque key) with the
// Model API code (type as an expression) through the variable names the code
// declares, so no name is ever guessed from casing.
const buildKeyNames = (snapshot, code) => {
	const expressions = new Map();
	const structureVars = readTypeDeclarations(
		code,
		{
			structure: /^var (\w+) = eSpace\.CreateStructure\("(\w+)"\);$/,
			item: /^var (\w+) = (\w+)\.CreateAttribute\("(\w+)"\);$/,
			nameOf: (match, vars) => `${vars.get(match[2])}.${match[3]}`,
		},
		(name, expression) => expressions.set(name, expression)
	);
	const names = new Map();
	for (const structure of snapshot.Structures) {
		for (const attribute of structure.Attributes) {
			const where = `${structure.Name}.${attribute.Name}`;
			const expression = expressions.get(where);
			const rendered = expression === undefined ? undefined : renderExpression(expression, structureVars);
			if (rendered !== undefined && attribute.DataType.startsWith('2UmDm')) {
				addKeyName(names, attribute.DataType, rendered, where);
			}
		}
	}
	return names;
};

// A name declared with different types in one element (a nested action
// reusing it) is ambiguous: it is left out rather than guessed.
const unambiguousTypes = (expressions) =>
	new Map([...expressions].filter(([, types]) => types.size === 1).map(([name, types]) => [name, [...types][0]]));

// Same join for the parameters of a block or action: the query gives each
// parameter's key, the element's own Model API code gives its type expression.
// Only keys outside the module (built-in and list types) are learned here.
const learnKeyNames = (names, element, code) => {
	const expressions = new Map();
	readTypeDeclarations(
		code,
		{
			structure:
				/^var (\w+) = eSpace\.(?:Structures\.Named|CreateStructure|Entities\.OfType<[\w.]+>\(\)\.Named)\("(\w+)"\);$/,
			item: /^var (\w+) = \w+\.Create(?:Input|Output)Parameter\("(\w+)"\);$/,
			nameOf: (match) => match[2],
		},
		(name, expression, structureVars) => {
			const rendered = renderExpression(expression, structureVars);
			if (rendered !== undefined) {
				expressions.set(name, (expressions.get(name) ?? new Set()).add(rendered));
			}
		}
	);
	const types = unambiguousTypes(expressions);
	const parameters = [
		...(element.InputParameters ?? []),
		...(element.OutputParameters ?? []),
		...(element.Events ?? []).flatMap((event) => event.InputParameters ?? []),
	];
	for (const parameter of parameters) {
		if (parameter.DataType.startsWith('2UmDm') && types.has(parameter.Name)) {
			addKeyName(names, parameter.DataType, types.get(parameter.Name), `${element.Name}.${parameter.Name}`);
		}
	}
};

const createResolver = (snapshot, keyNames) => {
	const localNames = new Map();
	for (const structure of snapshot.Structures) {
		localNames.set(encodeKey(structure.Key), structure.Name);
	}
	for (const entity of snapshot.Entities) {
		localNames.set(encodeKey(entity.Key), entity.Name);
	}
	const notes = new Map();
	const resolve = (key) => {
		if (key in TYPE_OVERRIDES) {
			notes.set(TYPE_OVERRIDES[key].type, TYPE_OVERRIDES[key].source);
			return TYPE_OVERRIDES[key].type;
		}
		if (keyNames.has(key)) {
			return keyNames.get(key);
		}
		// "<module>*<element>": the element part is the encoded key of a local
		// structure or entity, whatever the module part is.
		if (key.includes('*')) {
			const isIdentifier = key.endsWith(IDENTIFIER_SUFFIX);
			const name = localNames.get(key.split('*')[1].replace(IDENTIFIER_SUFFIX, ''));
			if (name !== undefined) {
				return isIdentifier ? `${name}.Id` : name;
			}
		}
		throw new Error(`Unresolved type key: ${key}`);
	};
	return { resolve, notes };
};

// ---------------------------------------------------------------------------
// Details that only the Model API code of an element carries
// ---------------------------------------------------------------------------

const literalPattern = String.raw`"((?:[^"\\]|\\.)*)"`;

const defaultValuesOf = (code, ownerVar) => {
	const parameters = new Map();
	for (const match of code.matchAll(
		new RegExp(String.raw`var (\w+) = ${ownerVar}\.CreateInputParameter\("(\w+)"\);`, 'g')
	)) {
		parameters.set(match[1], match[2]);
	}
	const defaults = new Map();
	for (const match of code.matchAll(
		new RegExp(String.raw`^[ \t]*(\w+)\.SetDefaultValue\(${literalPattern}\);`, 'gm')
	)) {
		if (parameters.has(match[1])) {
			defaults.set(parameters.get(match[1]), unescapeCSharp(match[2]));
		}
	}
	return defaults;
};

const parseBlockCode = (code) => {
	const block = /var (\w+) = \w+\.CreateBlock\("\w+"\);/.exec(code);
	if (!block) {
		return { defaults: new Map(), placeholders: [] };
	}
	const placeholders = [];
	for (const match of code.matchAll(
		/var (\w+) = [\w.]+\.CreateWidget<OutSystems\.Model\.UI\.Mobile\.Widgets\.IPlaceholderWidget>\("(\w+)"\);/g
	)) {
		const described = new RegExp(String.raw`^[ \t]*${match[1]}\.Description = ${literalPattern};`, 'm').exec(code);
		placeholders.push({
			name: match[2],
			description: described ? cleanText(unescapeCSharp(described[1])) : undefined,
		});
	}
	return { defaults: defaultValuesOf(code, block[1]), placeholders: sortByName(placeholders) };
};

const jsBodiesOf = (code) =>
	[...code.matchAll(new RegExp(String.raw`\.JavaScript = ${literalPattern};`, 'g'))].map((match) =>
		unescapeCSharp(match[1])
	);

const calledActionsOf = (code) =>
	[...code.matchAll(/var \w+ = eSpace\.ClientActions\.Named\("(\w+)"\);/g)].map((match) => match[1]);

const parseActionCode = (code) => {
	const action = /var (\w+) = eSpace\.CreateClientAction\("\w+"\);/.exec(code);
	return {
		defaults: action ? defaultValuesOf(code, action[1]) : new Map(),
		jsApi: jsBodiesOf(code).flatMap((body) => body.match(JS_API_PATTERN) ?? []),
		calls: calledActionsOf(code),
	};
};

// Reads the code of the given actions; those without code (of another module)
// are left out.
const readLevel = (names, readCode) =>
	names.map((action) => ({ action, code: readCode(action) })).filter(({ code }) => code !== undefined);

const actionNames = (level) => level.map(({ action }) => action).join(', ');

const unseenNames = (names, seen) => [...new Set(names)].filter((name) => !seen.has(name));

// Follows calls between client actions (public ones wrap private ones), level
// by level, and collects every JavaScript API function the action ends up
// calling. A call chain deeper than the limit fails, so jsApi is never
// silently incomplete.
const collectJsApi = (name, readCode) => {
	const seen = new Set([name]);
	const found = [];
	let level = readLevel([name], readCode);
	let depth = 0;
	while (level.length > 0) {
		if (depth > MAX_ACTION_DEPTH) {
			const deeper = actionNames(level);
			throw new Error(
				`${name} calls ${deeper} more than ${MAX_ACTION_DEPTH} levels deep, so its jsApi would be incomplete: raise MAX_ACTION_DEPTH`
			);
		}
		const called = [];
		for (const { code } of level) {
			const parsed = parseActionCode(code);
			found.push(...parsed.jsApi);
			called.push(...parsed.calls);
		}
		const fresh = unseenNames(called, seen);
		for (const action of fresh) {
			seen.add(action);
		}
		level = readLevel(fresh, readCode);
		depth += 1;
	}
	return found;
};

// ---------------------------------------------------------------------------
// Usage examples read from the sample module
// ---------------------------------------------------------------------------

const MIN_NOTE_LENGTH = 40;
const MAX_NOTES = 6;

const mapMatches = (code, pattern, toEntry) => new Map([...code.matchAll(pattern)].map((match) => toEntry(match)));

// Reads the screen code of the sample module and keeps only what concerns the
// library: which of its blocks the screen instantiates (inside which
// placeholder, with which arguments), which of its actions it runs, and the
// explanatory comments the authors left in the logic.
const parseSampleCode = (code) => {
	const libraryModules = new Set(
		[...code.matchAll(new RegExp(String.raw`var (\w+) = eSpace\.References\.Named\("${MODULE_NAME}"\);`, 'g'))].map(
			(match) => match[1]
		)
	);
	const flows = mapMatches(code, /var (\w+) = (\w+)\.MobileFlows\.Named\("\w+"\);/g, (match) => [match[1], match[2]]);
	const blockSources = mapMatches(
		code,
		/var (\w+) = (\w+)\.Nodes\.OfType<[^>]+>\(\)\.Named\("(\w+)"\);/g,
		(match) => [match[1], { name: match[3], fromLibrary: libraryModules.has(flows.get(match[2])) }]
	);
	// Each block instance is joined to the first SourceBlock assigned to its
	// variable, so no pattern has to span the lines in between.
	const sourceBlockOf = new Map();
	for (const match of code.matchAll(/^[ \t]*(\w+)\.SourceBlock = (\w+);$/gm)) {
		if (!sourceBlockOf.has(match[1])) {
			sourceBlockOf.set(match[1], match[2]);
		}
	}
	const instances = new Map();
	for (const match of code.matchAll(
		/var (\w+) = ([\w.]+)\.CreateWidget<[^>]*IMobileBlockInstanceWidget>\((?:"(\w+)")?\);$/gm
	)) {
		if (sourceBlockOf.has(match[1])) {
			instances.set(match[1], {
				parent: match[2],
				label: match[3],
				source: blockSources.get(sourceBlockOf.get(match[1])),
			});
		}
	}
	const placeholders = mapMatches(
		code,
		/var (\w+) = (\w+)\.PlaceholdersContent\.FirstOrDefault\(p => p\.Placeholder\?\.Name == "(\w+)"\);/g,
		(match) => [match[1], { instance: match[2], name: match[3] }]
	);
	const parameters = mapMatches(code, /var (\w+) = (\w+)\.InputParameters\.Named\("(\w+)"\);/g, (match) => [
		match[1],
		match[3],
	]);
	const libraryActions = (kind) =>
		mapMatches(code, new RegExp(String.raw`var (\w+) = (\w+)\.${kind}\.Named\("(\w+)"\);`, 'g'), (match) => [
			match[1],
			{ name: match[3], fromLibrary: libraryModules.has(match[2]) },
		]);
	const clientActions = libraryActions('ClientActions');
	const serverActions = libraryActions('ServerActions');

	const argumentsOf = (owner) =>
		Object.fromEntries(
			[
				...code.matchAll(
					new RegExp(String.raw`^[ \t]*${owner}\.SetArgumentValue\((\w+), (null|${literalPattern})\);`, 'gm')
				),
			]
				.filter((match) => match[2] !== 'null' && parameters.has(match[1]))
				.map((match) => [parameters.get(match[1]), unescapeCSharp(match[3])])
		);

	const blocks = [];
	for (const [variable, instance] of instances) {
		if (!instance.source?.fromLibrary) {
			continue;
		}
		const holder = placeholders.get(instance.parent);
		const holderBlock = holder ? instances.get(holder.instance)?.source : undefined;
		blocks.push({
			block: instance.source.name,
			instance: instance.label,
			inside: holderBlock?.fromLibrary ? `${holderBlock.name}.${holder.name}` : undefined,
			args: argumentsOf(variable),
		});
	}
	const calls = (actions) => {
		const seen = new Set();
		const found = [];
		for (const match of code.matchAll(/^[ \t]*(\w+)\.Action = (\w+);$/gm)) {
			const action = actions.get(match[2]);
			if (!action?.fromLibrary) {
				continue;
			}
			const entry = { action: action.name, args: argumentsOf(match[1]) };
			const signature = JSON.stringify(entry);
			if (!seen.has(signature)) {
				seen.add(signature);
				found.push(entry);
			}
		}
		return found;
	};
	const notes = [...code.matchAll(new RegExp(String.raw`\w+\.Text = ${literalPattern};`, 'g'))]
		.map((match) => cleanText(unescapeCSharp(match[1])))
		.filter(
			(text) =>
				text !== undefined &&
				text.length >= MIN_NOTE_LENGTH &&
				/^[A-Z]/.test(text) &&
				/[.!?)]$/.test(text) &&
				!NOTE_BOILERPLATE.test(text)
		);
	return {
		blocks,
		clientActions: calls(clientActions),
		serverActions: calls(serverActions),
		notes: [...new Set(notes)],
	};
};

const NOTE_KEY_LENGTH = 50;
const normalizeText = (text) =>
	text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();

// Sample screens often show a parameter's own description as help text; the
// file already carries those, so such notes are left out.
const createDescriptionFilter = (elements) => {
	const descriptions = [];
	const collect = (item) => {
		if (item.description) {
			descriptions.push(normalizeText(item.description));
		}
	};
	for (const element of elements) {
		collect(element);
		[
			...(element.inputs ?? []),
			...(element.outputs ?? []),
			...(element.attributes ?? []),
			...(element.placeholders ?? []),
		].forEach(collect);
		(element.events ?? []).forEach((event) => {
			collect(event);
			event.parameters.forEach(collect);
		});
	}
	return (note) => {
		const key = normalizeText(note).slice(0, NOTE_KEY_LENGTH);
		return descriptions.some((description) => description.includes(key));
	};
};

// Keeps only public elements: the documentation never mentions a non-public one,
// even when the sample uses it.
const buildExamples = (dir, snapshotFlows, publicNames, isDocumented) => {
	const examples = [];
	let dropped = 0;
	const keep = (items, names, field) => {
		const kept = items.filter((item) => names.has(item[field]));
		dropped += items.length - kept.length;
		return kept;
	};
	for (const flow of snapshotFlows) {
		for (const screen of flow.Nodes) {
			const code = readSource(dir, `sample/${screen.Name}.txt`);
			const parsed = parseSampleCode(code);
			examples.push({
				name: screen.Name,
				flow: flow.Name,
				blocks: keep(parsed.blocks, publicNames.blocks, 'block'),
				clientActions: keep(parsed.clientActions, publicNames.clientActions, 'action'),
				serverActions: keep(parsed.serverActions, publicNames.serverActions, 'action'),
				notes: parsed.notes.filter((note) => !isDocumented(note)).slice(0, MAX_NOTES),
			});
		}
	}
	if (dropped > 0) {
		console.log(`Examples: ${dropped} uses of non-public elements left out`);
	}
	// Sorted, because Service Studio does not list the sample's flows in a stable order.
	return examples
		.filter((example) => example.blocks.length + example.clientActions.length + example.serverActions.length > 0)
		.sort((a, b) => compareStrings(a.flow, b.flow) || compareStrings(a.name, b.name));
};

// ---------------------------------------------------------------------------
// Element builders (public surface only)
// ---------------------------------------------------------------------------

const toParameter = (parameter, resolve, defaults) => {
	const result = { name: parameter.Name, type: resolve(parameter.DataType) };
	if (parameter.IsMandatory !== undefined) {
		result.mandatory = parameter.IsMandatory;
	}
	if (defaults.has(parameter.Name)) {
		result.default = defaults.get(parameter.Name);
	}
	const description = cleanText(parameter.Description);
	if (description) {
		result.description = description;
	}
	return result;
};

const optionalConfigsOf = (inputs) =>
	inputs.filter((input) => OPTIONAL_CONFIGS_TYPE.test(input.type)).map((input) => input.name);

const toBlock = (flowName, node, resolve, details) => {
	const noDefaults = new Map();
	const inputs = (node.InputParameters ?? []).map((parameter) => toParameter(parameter, resolve, details.defaults));
	const events = (node.Events ?? []).map((event) => ({
		name: event.Name,
		description: DESCRIPTION_OVERRIDES[`${node.Name}/${event.Name}`] ?? cleanText(event.Description),
		parameters: sortByName(
			(event.InputParameters ?? []).map((parameter) => toParameter(parameter, resolve, noDefaults))
		),
	}));
	const block = {
		name: node.Name,
		flow: flowName,
		kind: BLOCK_KIND_BY_FLOW[flowName] ?? 'additional-block',
		description: cleanText(node.Description),
		inputs: sortByName(inputs),
		events: sortByName(events),
	};
	if (details.placeholders.length > 0) {
		block.placeholders = details.placeholders;
	}
	const optionalConfigs = optionalConfigsOf(inputs);
	if (optionalConfigs.length > 0) {
		block.optionalConfigs = optionalConfigs.sort(compareStrings);
	}
	return block;
};

const toServerAction = (action, resolve) => ({
	name: action.Name,
	kind: 'server-action',
	description: cleanText(action.Description),
	inputs: sortByName(action.InputParameters.map((parameter) => toParameter(parameter, resolve, new Map()))),
	outputs: sortByName(action.OutputParameters.map((parameter) => toParameter(parameter, resolve, new Map()))),
});

const toAction = (action, resolve, readCode) => {
	const details = parseActionCode(readCode(action.Name) ?? '');
	const noDefaults = new Map();
	const jsApi = [...new Set(collectJsApi(action.Name, readCode))].sort(compareStrings);
	return {
		name: action.Name,
		kind: 'client-action',
		description: cleanText(action.Description),
		inputs: sortByName(
			action.InputParameters.map((parameter) => toParameter(parameter, resolve, details.defaults))
		),
		outputs: sortByName(action.OutputParameters.map((parameter) => toParameter(parameter, resolve, noDefaults))),
		jsApi: jsApi.length > 0 ? jsApi : undefined,
	};
};

const toStructure = (structure, resolve) => ({
	name: structure.Name,
	description: cleanText(structure.Description),
	attributes: sortByName(structure.Attributes.map((attribute) => toParameter(attribute, resolve, new Map()))),
});

const toEnum = (entity) => ({
	name: entity.Name,
	values: entity.Records.map((record) => record.Identifier).sort(compareStrings),
});

// Every public block and client action needs its Model API code: without it the
// file would silently lose defaults, placeholders and jsApi. Private actions
// may be missing (an action of another module cannot be exported).
// export.json is written last by the exporter, only when every element was
// read, so its absence means a failed (or older) export.
const readExportManifest = (dir) => {
	const text = readOptional(dir, 'export.json');
	if (text === undefined) {
		throw new Error(
			`${dir} has no export.json: the export failed or was made by an older exporter, export it again`
		);
	}
	return JSON.parse(text);
};

// The sample flows the exporter read, each of which must have a file per node,
// so a screen that failed to export is not taken for one that was not asked for.
const exportedSampleFlows = (dir, manifest) => {
	if (manifest.sampleFlows.length === 0) {
		return [];
	}
	const flows = JSON.parse(readSource(dir, 'sample/list.json')).data.Root.MobileFlows.filter((flow) =>
		manifest.sampleFlows.includes(flow.Name)
	);
	const missing = flows
		.flatMap((flow) => flow.Nodes)
		.map((node) => `sample/${node.Name}.txt`)
		.filter((relative) => !fs.existsSync(path.join(dir, relative)));
	if (missing.length > 0) {
		throw new Error(`The export is incomplete, export it again. Missing:\n  ${missing.join('\n  ')}`);
	}
	return flows;
};

const assertCompleteExport = (dir, publicNodes, publicActions) => {
	const missing = [
		...publicNodes.map((node) => `blocks/${node.Name}.txt`),
		...publicActions.map((action) => `actions/${action.Name}.txt`),
	].filter((relative) => !fs.existsSync(path.join(dir, relative)));
	if (missing.length > 0) {
		throw new Error(`The export is incomplete, export it again. Missing:\n  ${missing.join('\n  ')}`);
	}
};

const build = (dir) => {
	const snapshot = JSON.parse(readSource(dir, 'query.json')).data.Root;
	const publicNodes = snapshot.MobileFlows.flatMap((flow) => flow.Nodes).filter((item) => item.Public === true);
	const publicActions = snapshot.ClientActions.filter((item) => item.Public === true);
	const manifest = readExportManifest(dir);
	assertCompleteExport(dir, publicNodes, publicActions);
	console.log(
		`Source: ${snapshot.Name}, ${/Version \d+\.\d+\.\d+/.exec(snapshot.Description ?? '') ?? 'no version'}`
	);
	const actionCode = (name) =>
		readOptional(dir, `actions/${name}.txt`) ?? readOptional(dir, `private-actions/${name}.txt`);
	const keyNames = buildKeyNames(snapshot, readSource(dir, 'structures.txt'));
	for (const node of publicNodes) {
		learnKeyNames(keyNames, node, readSource(dir, `blocks/${node.Name}.txt`));
	}
	for (const action of publicActions) {
		learnKeyNames(keyNames, action, actionCode(action.Name));
	}
	const { resolve, notes } = createResolver(snapshot, keyNames);
	const blocks = [];
	for (const flow of snapshot.MobileFlows) {
		for (const node of flow.Nodes.filter((item) => item.Public === true)) {
			blocks.push(toBlock(flow.Name, node, resolve, parseBlockCode(readSource(dir, `blocks/${node.Name}.txt`))));
		}
	}
	const actions = snapshot.ClientActions.filter((action) => action.Public === true).map((action) =>
		toAction(action, resolve, actionCode)
	);
	const serverActions = (snapshot.ServerActions ?? [])
		.filter((action) => action.Public === true)
		.map((action) => toServerAction(action, resolve));
	const structures = snapshot.Structures.filter((structure) => structure.Public === true).map((structure) =>
		toStructure(structure, resolve)
	);
	const enums = snapshot.Entities.filter((entity) => entity.Public === true).map(toEnum);
	const version = /Version (\d+\.\d+\.\d+)/.exec(snapshot.Description ?? '');
	const sampleFlows = exportedSampleFlows(dir, manifest);
	const publicNames = {
		blocks: new Set(blocks.map((block) => block.name)),
		clientActions: new Set(actions.map((action) => action.name)),
		serverActions: new Set(serverActions.map((action) => action.name)),
	};
	const examples = buildExamples(
		dir,
		sampleFlows,
		publicNames,
		createDescriptionFilter([...blocks, ...actions, ...serverActions, ...structures])
	);
	if (sampleFlows.length > 0 && examples.length === 0) {
		throw new Error(`The sample screens use no public element of ${MODULE_NAME}: check the module name`);
	}
	return dropUndefined({
		$comment: `Low-code surface of ${PRODUCT_TITLE}, public elements only. Generated by scripts/generate-lowcode.js from the ${MODULE_NAME} module; do not edit by hand. Use these blocks, parameters, placeholders and client actions first; use the JavaScript API (jsApi, and api.json) only to extend behaviour they do not offer.`,
		module: {
			name: MODULE_NAME,
			platform: 'OutSystems 11 (Reactive)',
			moduleVersion: version ? version[1] : undefined,
		},
		escalation: ESCALATION,
		blocks: sortByName(blocks),
		clientActions: sortByName(actions),
		serverActions: sortByName(serverActions),
		structures: sortByName(structures),
		enums: sortByName(enums),
		examples: examples.length > 0 ? examples : undefined,
		typeNotes: Object.fromEntries([...notes.entries()].sort((a, b) => compareStrings(a[0], b[0]))),
	});
};

// ---------------------------------------------------------------------------
// Validation of the written file (needs no Service Studio)
// ---------------------------------------------------------------------------

const BUILTIN_TYPES = new Set([
	'BinaryData',
	'Boolean',
	'Currency',
	'Date',
	'DateTime',
	'Decimal',
	'Email',
	'Integer',
	'LongInteger',
	'Object',
	'PhoneNumber',
	'Text',
	'Time',
]);

const baseTypeName = (type) => {
	const list = /^List<(.+)>$/.exec(type);
	return (list ? list[1] : type).replace(/\.Id$/, '');
};

const jsApiProblems = (doc) => {
	const api = JSON.parse(fs.readFileSync(API_FILE, 'utf8')).api;
	const problems = [];
	for (const action of doc.clientActions) {
		for (const call of action.jsApi ?? []) {
			const split = call.lastIndexOf('.');
			const functions = api[call.slice(0, split)]?.[API_MEMBERS] ?? {};
			if (!(call.slice(split + 1) in functions)) {
				problems.push(`${action.name}: ${call} is not in ${path.basename(API_FILE)}`);
			}
		}
	}
	return problems;
};

// Every block and action an example uses must be a documented (public) element,
// and every argument must be a parameter of it.
const exampleProblems = (doc) => {
	const blocks = new Map(doc.blocks.map((block) => [block.name, new Set(block.inputs.map((input) => input.name))]));
	const clientActions = new Map(
		doc.clientActions.map((action) => [action.name, new Set(action.inputs.map((input) => input.name))])
	);
	const serverActions = new Map(
		doc.serverActions.map((action) => [action.name, new Set(action.inputs.map((input) => input.name))])
	);
	const problems = [];
	const check = (example, kind, known, name, args) => {
		if (!known.has(name)) {
			problems.push(`example ${example}: ${kind} ${name} is not documented`);
			return;
		}
		Object.keys(args)
			.filter((arg) => !known.get(name).has(arg))
			.forEach((arg) => problems.push(`example ${example}: ${name} has no parameter ${arg}`));
	};
	for (const example of doc.examples ?? []) {
		example.blocks.forEach((use) => check(example.name, 'block', blocks, use.block, use.args));
		example.clientActions.forEach((use) =>
			check(example.name, 'client action', clientActions, use.action, use.args)
		);
		example.serverActions.forEach((use) =>
			check(example.name, 'server action', serverActions, use.action, use.args)
		);
	}
	return problems;
};

// Module descriptions and sample notes are free text: they must not leak an
// internal tool host into a public repository.
const internalHostProblems = (text) =>
	INTERNAL_HOSTS.filter((host) => text.includes(host)).map(
		(host) => `internal host "${host}" found; fix the text in the module or add a description override`
	);

const serialize = (doc) => {
	const text = `${JSON.stringify(doc, null, '\t')}\n`;
	const problems = internalHostProblems(text);
	if (problems.length > 0) {
		throw new Error(problems.join('\n'));
	}
	return text;
};

const validate = (file) => {
	const text = fs.readFileSync(file, 'utf8');
	const doc = JSON.parse(text);
	const known = new Set([...BUILTIN_TYPES, ...doc.structures.map((s) => s.name), ...doc.enums.map((e) => e.name)]);
	const problems = [];
	const check = (owner, parameter) => {
		if (!known.has(baseTypeName(parameter.type))) {
			problems.push(
				`${owner}.${parameter.name}: type ${parameter.type} is not a built-in type or a public structure/enum`
			);
		}
	};
	for (const block of doc.blocks) {
		block.inputs.forEach((input) => check(block.name, input));
		block.events.forEach((event) =>
			event.parameters.forEach((parameter) => check(`${block.name}/${event.name}`, parameter))
		);
	}
	for (const action of [...doc.clientActions, ...doc.serverActions]) {
		[...action.inputs, ...action.outputs].forEach((parameter) => check(action.name, parameter));
	}
	for (const structure of doc.structures) {
		structure.attributes.forEach((attribute) => check(structure.name, attribute));
	}
	return [...problems, ...jsApiProblems(doc), ...exampleProblems(doc), ...internalHostProblems(text)];
};

const main = () => {
	if (process.argv.includes('--validate')) {
		const problems = validate(OUT_FILE);
		problems.forEach((problem) => console.error(problem));
		console.log(
			problems.length === 0 ? 'lowcode.json: all references resolve' : `lowcode.json: ${problems.length} problems`
		);
		process.exit(problems.length === 0 ? 0 : 1);
	}
	const sourceDir = argValue('--source');
	if (!sourceDir) {
		console.error('Usage: node scripts/generate-lowcode.js --source <dir> | --validate');
		process.exit(2);
	}
	const output = build(path.resolve(sourceDir));
	fs.writeFileSync(OUT_FILE, serialize(output));
	console.log(
		`Wrote ${path.relative(ROOT, OUT_FILE)}: ${output.blocks.length} blocks, ${output.clientActions.length} client actions, ${output.structures.length} structures, ${output.enums.length} enums`
	);
};

main();
