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
 * and optionally sample/<Screen>.txt (Model API code of sample screens).
 *
 * Only PUBLIC elements are documented. Output is deterministic: sorted keys,
 * code-unit ordering, LF line endings, no dates, keys or ids of the module.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const OUT_FILE = path.join(ROOT, 'schemas', 'outsystems-data-grid.lowcode.json');
const API_FILE = path.join(ROOT, 'schemas', 'outsystems-data-grid.api.json');

const MODULE_KEY_PREFIX = 'fn_P9SbK5EO1hMwSQpj9Cw';
const IDENTIFIER_SUFFIX = '.#IdentifierType';
const JS_API_PATTERN = /OutSystems\.GridAPI(?:\.\w+)+/g;
const MAX_ACTION_DEPTH = 4;

// Order in which an agent should reach for the elements.
const ESCALATION = [
	{ step: 1, use: 'block-parameters', what: 'Input parameters on the Grid block and on each column block' },
	{
		step: 2,
		use: 'optional-configs',
		what: 'The OptionalConfigs structure on a column block for per-column behaviour',
	},
	{
		step: 3,
		use: 'additional-blocks',
		what: 'Column, Pagination, ContextMenu, Accelerators and event blocks added to the screen',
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
	'2UmDmepsh0WSfJ_D1JexCA*UFyKhgq7QIxBWNqRTggVtw': {
		type: 'List<Integer>',
		source: 'verified in the Model API code of SetRowAsSelected',
	},
	'2UmDmepsh0WSfJ_D1JexCA*YjQe6xq8waZKahIvRfP15A': {
		type: 'List<NumberAggregateConditionalFormat>',
		source: 'verified in the Model API code of SetNumberAggregateConditionalFormatting',
	},
	'2UmDmepsh0WSfJ_D1JexCA*V0DejjDtIU2u1eHsZ158BA': {
		type: 'Object',
		source: 'the Model API prints NOT_IMPLEMENTED for it; named Object because ArrangeData.Data takes it ("use ToObject()") and the JavaScript handles (grid object, callback) are opaque',
	},
	'2UmDmepsh0WSfJ_D1JexCA*ft0uMKaxYcXxcfuED+3yuQ': {
		type: 'List<ActiveFilters>',
		source: 'inferred from the OnFiltersChange event parameter name and the ActiveFilters structure',
	},
	'2UmDmepsh0WSfJ_D1JexCA*P+PAlEsok+htMUulQcQHsQ': {
		type: 'List<ActiveSorts>',
		source: 'inferred from the OnSortChange event parameter name and the ActiveSorts structure',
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
	Pagination: 'additional-block',
	Structures: 'main-block',
};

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
		if (key.startsWith(`${MODULE_KEY_PREFIX}*`)) {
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

// Follows calls between client actions (public ones wrap private ones) and
// collects every JavaScript API function the action ends up calling.
const collectJsApi = (name, readCode, depth, seen) => {
	const code = readCode(name);
	if (code === undefined || seen.has(name) || depth > MAX_ACTION_DEPTH) {
		return [];
	}
	seen.add(name);
	const parsed = parseActionCode(code);
	return [...parsed.jsApi, ...parsed.calls.flatMap((called) => collectJsApi(called, readCode, depth + 1, seen))];
};

// ---------------------------------------------------------------------------
// Usage examples read from the sample module
// ---------------------------------------------------------------------------

const MIN_NOTE_LENGTH = 40;
const MAX_NOTES = 6;
// Comments that Service Studio or the sample template put in every screen.
const NOTE_BOILERPLATE =
	/This action runs when the Screen is ready|This action will run before navigating|Get the data to be displayed|This action is necessary to convert|Return the fetched data|The data is required to be provided to the Data Grid in a JSON format/;

const mapMatches = (code, pattern, toEntry) => new Map([...code.matchAll(pattern)].map((match) => toEntry(match)));

// Reads the screen code of the sample module and keeps only what concerns the
// Data Grid: which of its blocks the screen instantiates (inside which
// placeholder, with which arguments), which of its actions it runs, and the
// explanatory comments the authors left in the logic.
const parseSampleCode = (code) => {
	const gridModules = new Set(
		[...code.matchAll(/var (\w+) = eSpace\.References\.Named\("OutSystemsDataGrid"\);/g)].map((match) => match[1])
	);
	const flows = mapMatches(code, /var (\w+) = (\w+)\.MobileFlows\.Named\("\w+"\);/g, (match) => [match[1], match[2]]);
	const blockSources = mapMatches(
		code,
		/var (\w+) = (\w+)\.Nodes\.OfType<[^>]+>\(\)\.Named\("(\w+)"\);/g,
		(match) => [match[1], { name: match[3], fromGrid: gridModules.has(flows.get(match[2])) }]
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
	const gridActions = (kind) =>
		mapMatches(code, new RegExp(String.raw`var (\w+) = (\w+)\.${kind}\.Named\("(\w+)"\);`, 'g'), (match) => [
			match[1],
			{ name: match[3], fromGrid: gridModules.has(match[2]) },
		]);
	const clientActions = gridActions('ClientActions');
	const serverActions = gridActions('ServerActions');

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
		if (!instance.source?.fromGrid) {
			continue;
		}
		const holder = placeholders.get(instance.parent);
		const holderBlock = holder ? instances.get(holder.instance)?.source : undefined;
		blocks.push({
			block: instance.source.name,
			instance: instance.label,
			inside: holderBlock?.fromGrid ? `${holderBlock.name}.${holder.name}` : undefined,
			args: argumentsOf(variable),
		});
	}
	const calls = (actions) => {
		const seen = new Set();
		const found = [];
		for (const match of code.matchAll(/^[ \t]*(\w+)\.Action = (\w+);$/gm)) {
			const action = actions.get(match[2]);
			if (!action?.fromGrid) {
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
				!NOTE_BOILERPLATE.test(text)
		);
	return {
		blocks,
		clientActions: calls(clientActions),
		serverActions: calls(serverActions),
		notes: [...new Set(notes)].slice(0, MAX_NOTES),
	};
};

// Keeps only public elements: the documentation never mentions a non-public one,
// even when the sample uses it.
const buildExamples = (dir, snapshotFlows, publicNames) => {
	const examples = [];
	let dropped = 0;
	const keep = (items, names, field) => {
		const kept = items.filter((item) => names.has(item[field]));
		dropped += items.length - kept.length;
		return kept;
	};
	for (const flow of snapshotFlows) {
		for (const screen of flow.Nodes) {
			const code = readOptional(dir, `sample/${screen.Name}.txt`);
			if (code === undefined) {
				continue;
			}
			const parsed = parseSampleCode(code);
			examples.push({
				name: screen.Name,
				flow: flow.Name,
				blocks: keep(parsed.blocks, publicNames.blocks, 'block'),
				clientActions: keep(parsed.clientActions, publicNames.clientActions, 'action'),
				serverActions: keep(parsed.serverActions, publicNames.serverActions, 'action'),
				notes: parsed.notes,
			});
		}
	}
	if (dropped > 0) {
		console.log(`Examples: ${dropped} uses of non-public elements left out`);
	}
	return examples.filter(
		(example) => example.blocks.length + example.clientActions.length + example.serverActions.length > 0
	);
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
	inputs.filter((input) => input.type.endsWith('OptionalConfigs')).map((input) => input.name);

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
	const jsApi = [...new Set(collectJsApi(action.Name, readCode, 0, new Set()))].sort(compareStrings);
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

const build = (dir) => {
	const snapshot = JSON.parse(readSource(dir, 'query.json')).data.Root;
	const { resolve, notes } = createResolver(snapshot, buildKeyNames(snapshot, readSource(dir, 'structures.txt')));
	const actionCode = (name) =>
		readOptional(dir, `actions/${name}.txt`) ?? readOptional(dir, `private-actions/${name}.txt`);
	const blocks = [];
	for (const flow of snapshot.MobileFlows) {
		for (const node of flow.Nodes.filter((item) => item.Public === true)) {
			const code = readOptional(dir, `blocks/${node.Name}.txt`);
			blocks.push(
				toBlock(
					flow.Name,
					node,
					resolve,
					code === undefined ? { defaults: new Map(), placeholders: [] } : parseBlockCode(code)
				)
			);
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
	const sampleList = readOptional(dir, 'sample/list.json');
	const publicNames = {
		blocks: new Set(blocks.map((block) => block.name)),
		clientActions: new Set(actions.map((action) => action.name)),
		serverActions: new Set(serverActions.map((action) => action.name)),
	};
	const examples =
		sampleList === undefined ? [] : buildExamples(dir, JSON.parse(sampleList).data.Root.MobileFlows, publicNames);
	return dropUndefined({
		$comment:
			'Low-code surface of the OutSystems Data Grid, public elements only. Generated by scripts/generate-lowcode.js from the OutSystemsDataGrid module; do not edit by hand. Use these blocks, parameters, placeholders and client actions first; use the JavaScript API (jsApi, and api.json) only to extend behaviour they do not offer.',
		module: {
			name: snapshot.Name,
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

const BUILTIN_TYPES = new Set(['Boolean', 'Date', 'DateTime', 'Decimal', 'Integer', 'LongInteger', 'Object', 'Text']);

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
			const methods = api[call.slice(0, split)]?.methods ?? {};
			if (!(call.slice(split + 1) in methods)) {
				problems.push(`${action.name}: ${call} is not in outsystems-data-grid.api.json`);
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

const validate = (file) => {
	const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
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
	return [...problems, ...jsApiProblems(doc), ...exampleProblems(doc)];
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
	fs.writeFileSync(OUT_FILE, `${JSON.stringify(output, null, '\t')}\n`);
	console.log(
		`Wrote ${path.relative(ROOT, OUT_FILE)}: ${output.blocks.length} blocks, ${output.clientActions.length} client actions, ${output.structures.length} structures, ${output.enums.length} enums`
	);
};

main();
