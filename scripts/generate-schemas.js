/**
 * Generates machine-readable context for agents and tools from the TypeScript
 * sources, so it cannot drift from the code:
 *
 *   schemas/outsystems-data-grid.config.schema.json  JSON Schema of the Version2
 *       configuration objects (chart + AddOns). The library copies every JSON
 *       key onto the config object, so the public fields of the config classes
 *       are the accepted keys.
 *   schemas/outsystems-data-grid.api.json            Public API methods, enums and
 *       error codes.
 *
 *   node scripts/generate-schemas.js          write the files
 *   node scripts/generate-schemas.js --check  exit 1 if they are stale
 *
 * Output is deterministic: sorted keys, repo-relative paths, no line numbers,
 * no dates and no package version (the release task bumps the version in a
 * [skip ci] commit without regenerating, which would break --check).
 */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'schemas');
const CONFIG_SCHEMA_FILE = path.join(OUT_DIR, 'outsystems-data-grid.config.schema.json');
const API_FILE = path.join(OUT_DIR, 'outsystems-data-grid.api.json');

const MAX_OBJECT_DEPTH = 3;
const TYPE_FORMAT = ts.TypeFormatFlags.UseFullyQualifiedType | ts.TypeFormatFlags.NoTruncation;

// ---------------------------------------------------------------------------
// Program and AST helpers
// ---------------------------------------------------------------------------

const createProgram = () => {
	const configPath = path.join(ROOT, 'tsconfig.json');
	const { config, error } = ts.readConfigFile(configPath, ts.sys.readFile);
	if (error) {
		throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'));
	}
	const parsed = ts.parseJsonConfigFileContent(config, ts.sys, ROOT);
	const options = { ...parsed.options, noEmit: true, outFile: undefined };
	return ts.createProgram(parsed.fileNames, options);
};

const relativeFile = (node) => path.relative(ROOT, node.getSourceFile().fileName).replaceAll('\\', '/');

/** Dotted namespace path of a node, e.g. OSFramework.DataGrid.Enum */
const namespaceOf = (node) => {
	const names = [];
	for (let current = node.parent; current; current = current.parent) {
		if (ts.isModuleDeclaration(current)) {
			names.unshift(current.name.text);
		}
	}
	// `namespace A.B.C {}` is a single declaration whose name is already dotted
	return names.join('.');
};

const hasModifier = (node, kind) => !!node.modifiers?.some((modifier) => modifier.kind === kind);

const isPublicInstanceMember = (declaration) =>
	!hasModifier(declaration, ts.SyntaxKind.PrivateKeyword) &&
	!hasModifier(declaration, ts.SyntaxKind.ProtectedKeyword) &&
	!hasModifier(declaration, ts.SyntaxKind.StaticKeyword);

const walk = (program, visit) => {
	for (const sourceFile of program.getSourceFiles()) {
		if (sourceFile.isDeclarationFile || !sourceFile.fileName.startsWith(ROOT.replaceAll('\\', '/'))) {
			continue;
		}
		const recurse = (node) => {
			visit(node);
			ts.forEachChild(node, recurse);
		};
		recurse(sourceFile);
	}
};

// Normalize line endings: sources may be checked out with CRLF, and the escaped
// "\r\n" inside JSON strings would differ between machines and fail --check.
const docOf = (checker, symbol) =>
	ts.displayPartsToString(symbol.getDocumentationComment(checker)).replace(/\r\n?/g, '\n').trim();

const compareStrings = (a, b) => {
	if (a < b) {
		return -1;
	}
	return a > b ? 1 : 0;
};

const byKey = (entries) => Object.fromEntries(entries.sort(([a], [b]) => compareStrings(a, b)));

// ---------------------------------------------------------------------------
// Type -> JSON Schema
// ---------------------------------------------------------------------------

// Set by main(). Types declared in the TypeScript lib files (Date, Map, ...) are not expanded: their members
// include symbol-keyed properties named after an internal symbol id ("__@toPrimitive@228"), and that id changes
// with the order the compiler loads files, which differs between operating systems.
let libraryProgram;
const isLibraryType = (type) =>
	!!libraryProgram &&
	!!type.symbol?.declarations?.some((declaration) =>
		libraryProgram.isSourceFileDefaultLibrary(declaration.getSourceFile())
	);

const typeName = (checker, type) => checker.typeToString(type, undefined, TYPE_FORMAT);

const isEnumUnion = (type) =>
	type.isUnion() && type.types.length > 0 && type.types.every((member) => member.flags & ts.TypeFlags.EnumLiteral);

const isEnumType = (type) => isEnumUnion(type) || (type.flags & ts.TypeFlags.EnumLiteral && type.isLiteral());

const enumToSchema = (checker, type) => {
	const members = type.isUnion() ? type.types : [type];
	const values = members.map((member) => member.value);
	return {
		type: typeof values[0] === 'number' ? 'number' : 'string',
		enum: values,
		'x-ts-type': typeName(checker, type),
	};
};

/** Schema for string, number and boolean types, or undefined when `type` is none of them. */
const primitiveToSchema = (type) => {
	const { flags } = type;
	if (flags & ts.TypeFlags.StringLike) {
		return type.isStringLiteral() ? { const: type.value } : { type: 'string' };
	}
	if (flags & ts.TypeFlags.NumberLike) {
		return { type: 'number' };
	}
	if (flags & ts.TypeFlags.BooleanLike) {
		return { type: 'boolean' };
	}
	return undefined;
};

const unionToSchema = (checker, type, depth, seen) => {
	const members = type.types.filter((member) => !(member.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null)));
	if (members.every((member) => member.flags & ts.TypeFlags.BooleanLike)) {
		return { type: 'boolean' };
	}
	const schemas = members.map((member) => typeToSchema(checker, member, depth, seen));
	return schemas.length === 1 ? schemas[0] : { anyOf: schemas };
};

const objectToSchema = (checker, type, depth, seen) => {
	if (type.getCallSignatures().length > 0) {
		return {};
	}
	if (depth >= MAX_OBJECT_DEPTH || seen.has(type) || isLibraryType(type)) {
		return { type: 'object', 'x-ts-type': typeName(checker, type) };
	}
	const nextSeen = new Set(seen).add(type);
	return {
		type: 'object',
		'x-ts-type': typeName(checker, type),
		properties: propertiesToSchema(checker, type, depth + 1, nextSeen, () => true),
	};
};

const typeToSchema = (checker, type, depth, seen) => {
	if (isEnumType(type)) {
		return enumToSchema(checker, type);
	}
	const primitive = primitiveToSchema(type);
	if (primitive) {
		return primitive;
	}
	if (type.isUnion()) {
		return unionToSchema(checker, type, depth, seen);
	}
	if (checker.isArrayType(type)) {
		const [element] = checker.getTypeArguments(type);
		return { type: 'array', items: element ? typeToSchema(checker, element, depth, seen) : {} };
	}
	if (type.flags & ts.TypeFlags.Object) {
		return objectToSchema(checker, type, depth, seen);
	}
	return {};
};

/** Properties of `type` as a schema `properties` map. No `required`: configs are partial. */
const propertiesToSchema = (checker, type, depth, seen, accept) => {
	const entries = [];
	for (const property of checker.getPropertiesOfType(type)) {
		const declaration = property.valueDeclaration ?? property.declarations?.[0];
		if (!declaration || property.name.startsWith('__@') || !accept(declaration, property)) {
			continue;
		}
		const propertyType = checker.getTypeOfSymbolAtLocation(property, declaration);
		const schema = typeToSchema(checker, propertyType, depth, seen);
		const description = docOf(checker, property);
		if (description) {
			schema.description = description;
		}
		entries.push([property.name, schema]);
	}
	return byKey(entries);
};

// ---------------------------------------------------------------------------
// Config schema
// ---------------------------------------------------------------------------

/** Input contract: interfaces the JSON passed from OutSystems is typed as. */
const isInputInterface = (node) =>
	ts.isInterfaceDeclaration(node) &&
	namespaceOf(node) === 'OSFramework.DataGrid.Types' &&
	(node.name.text === 'IGridConfig' ||
		node.name.text === 'IColumnConfigs' ||
		node.name.text.endsWith('ColumnExtraConfigs'));

/** Internal config classes: public fields are what the library reads; unknown JSON keys are copied too. */
const isConfigClass = (node) =>
	ts.isClassDeclaration(node) &&
	!!node.name &&
	namespaceOf(node).startsWith('OSFramework.DataGrid.Configuration') &&
	/Config/.test(node.name.text) &&
	node.name.text !== 'AbstractConfiguration';

const isPublicField = (declaration) =>
	(ts.isPropertySignature(declaration) ||
		(ts.isPropertyDeclaration(declaration) && isPublicInstanceMember(declaration))) &&
	!declaration.name.getText().startsWith('_');

const buildConfigSchema = (program, checker) => {
	const defs = [];
	walk(program, (node) => {
		const isInterface = isInputInterface(node);
		if (!isInterface && !isConfigClass(node)) {
			return;
		}
		const type = checker.getTypeAtLocation(node);
		const properties = propertiesToSchema(checker, type, 0, new Set(), isPublicField);
		const symbol = checker.getSymbolAtLocation(node.name);
		defs.push([
			`${namespaceOf(node)}.${node.name.text}`,
			{
				type: 'object',
				description: (symbol && docOf(checker, symbol)) || undefined,
				'x-kind': isInterface ? 'input-interface' : 'config-class',
				'x-source': relativeFile(node),
				'x-abstract': hasModifier(node, ts.SyntaxKind.AbstractKeyword) || undefined,
				properties,
			},
		]);
	});
	if (defs.length === 0) {
		throw new Error('No config types found; the generator needs updating.');
	}
	return {
		$schema: 'https://json-schema.org/draft/2020-12/schema',
		title: 'OutSystems Data Grid configuration objects',
		description:
			'Generated by scripts/generate-schemas.js from the TypeScript sources. ' +
			'x-kind "input-interface" entries (OSFramework.DataGrid.Types) are the types of the JSON passed to ' +
			'GridManager.CreateGrid (IGridConfig), to ColumnManager.CreateColumn configs (IColumnConfigs) and to its ' +
			'editorConfig (the per-column-type *ColumnExtraConfigs). x-kind "config-class" entries ' +
			'(OSFramework.DataGrid.Configuration) are the internal classes built from them; their public fields are what ' +
			'the library reads, and they can use different names than the JSON keys (for example the Dropdown JSON key ' +
			'"datamap" becomes the field dropdownOptions). Prefer the input-interface entries when writing JSON. ' +
			'All keys are optional here: the source does not mark required ones. Fields typed as plain strings or numbers ' +
			'may accept only certain values; this schema cannot know which.',
		$defs: byKey(defs),
	};
};

// ---------------------------------------------------------------------------
// API metadata
// ---------------------------------------------------------------------------

/** Namespaces under OutSystems.GridAPI that are internal plumbing, not public API. */
const INTERNAL_API_NAMESPACES = ['OutSystems.GridAPI.Auxiliary', 'OutSystems.GridAPI.Performance'];

const isPublicApiNamespace = (namespace) =>
	(namespace === 'OutSystems.GridAPI' || namespace.startsWith('OutSystems.GridAPI.')) &&
	!INTERNAL_API_NAMESPACES.some((internal) => namespace === internal || namespace.startsWith(internal + '.'));

const describeSignature = (checker, signature) => ({
	parameters: signature.parameters.map((parameter) => {
		const parameterDeclaration = parameter.valueDeclaration;
		return {
			name: parameter.name,
			type: typeName(checker, checker.getTypeOfSymbolAtLocation(parameter, parameterDeclaration)),
			rest: !!parameterDeclaration.dotDotDotToken || undefined,
			optional:
				!!(
					parameterDeclaration.dotDotDotToken ||
					parameterDeclaration.questionToken ||
					parameterDeclaration.initializer
				) || undefined,
		};
	}),
	returns: typeName(checker, signature.getReturnType()),
});

/**
 * Public API: exported functions of the OutSystems.GridAPI.* namespaces. Some are
 * declared as `export const X = MeasurePerformance(name, fn)`; the generic keeps
 * the signature of fn, so both forms are read through the checker. The legacy
 * `GridAPI.*` namespaces (without the OutSystems prefix) only forward to these
 * and log a deprecation warning, so they are not listed.
 */
const buildApi = (program, checker) => {
	const byNamespace = new Map();
	const add = (node, name, signature) => {
		const namespace = namespaceOf(node);
		if (!isPublicApiNamespace(namespace)) {
			return;
		}
		const symbol = checker.getSymbolAtLocation(node.name);
		if (!byNamespace.has(namespace)) {
			byNamespace.set(namespace, { 'x-source': new Set(), methods: [] });
		}
		const entry = byNamespace.get(namespace);
		entry['x-source'].add(relativeFile(node));
		entry.methods.push([
			name,
			{ description: (symbol && docOf(checker, symbol)) || undefined, ...describeSignature(checker, signature) },
		]);
	};
	walk(program, (node) => {
		if (ts.isFunctionDeclaration(node) && node.name && hasModifier(node, ts.SyntaxKind.ExportKeyword)) {
			const signature = checker.getSignatureFromDeclaration(node);
			add(node, node.name.text, signature);
		} else if (
			ts.isVariableDeclaration(node) &&
			ts.isIdentifier(node.name) &&
			node.initializer &&
			hasModifier(node.parent.parent, ts.SyntaxKind.ExportKeyword)
		) {
			const [signature] = checker.getSignaturesOfType(checker.getTypeAtLocation(node), ts.SignatureKind.Call);
			if (signature) {
				add(node, node.name.text, signature);
			}
		}
	});
	return byKey(
		[...byNamespace].map(([namespace, entry]) => [
			namespace,
			{
				'x-source': [...entry['x-source']].sort(compareStrings),
				methods: byKey(entry.methods),
			},
		])
	);
};

const buildEnums = (program, checker) => {
	const enums = [];
	walk(program, (node) => {
		if (!ts.isEnumDeclaration(node) || !namespaceOf(node).startsWith('OSFramework.DataGrid')) {
			return;
		}
		const values = node.members.map((member) => [member.name.getText(), checker.getConstantValue(member)]);
		enums.push([
			`${namespaceOf(node)}.${node.name.text}`,
			{ 'x-source': relativeFile(node), values: Object.fromEntries(values) },
		]);
	});
	return byKey(enums);
};

const buildApiFile = (program, checker) => {
	const api = buildApi(program, checker);
	if (Object.keys(api).length === 0) {
		throw new Error('No public API found; the generator needs updating.');
	}
	return {
		description:
			'Generated by scripts/generate-schemas.js from the TypeScript sources. `api` lists the exported functions of ' +
			'each OutSystems.GridAPI namespace (the deprecated GridAPI.* forwarding namespaces are not listed). `enums` ' +
			'are the enums under OSFramework.DataGrid, including grid/column/context-menu event names (Event.*), ' +
			'ColumnType, and ErrorCodes/ErrorMessages.',
		api,
		enums: buildEnums(program, checker),
	};
};

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

const INTERNAL_HOSTS = ['atlassian.net', 'slack.com', 'figma.com', 'dev.azure.com'];

const serialize = (value) => {
	const text = JSON.stringify(value, null, '\t') + '\n';
	for (const host of INTERNAL_HOSTS) {
		if (text.includes(host)) {
			throw new Error(`Internal host "${host}" found in generated schema; remove it from the source comments.`);
		}
	}
	return text;
};

const main = () => {
	const program = createProgram();
	libraryProgram = program;
	const checker = program.getTypeChecker();
	const outputs = [
		[CONFIG_SCHEMA_FILE, serialize(buildConfigSchema(program, checker))],
		[API_FILE, serialize(buildApiFile(program, checker))],
	];

	if (process.argv.includes('--check')) {
		const stale = outputs.filter(([file, text]) => {
			const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n') : '';
			return current !== text;
		});
		if (stale.length > 0) {
			console.error(`Out of date: ${stale.map(([file]) => path.relative(ROOT, file)).join(', ')}`);
			console.error('Run: npm run schemas:generate');
			process.exit(1);
		}
		console.log('schemas/ is up to date.');
		return;
	}

	fs.mkdirSync(OUT_DIR, { recursive: true });
	for (const [file, text] of outputs) {
		fs.writeFileSync(file, text);
		console.log(`Wrote ${path.relative(ROOT, file)} (${text.split('\n').length} lines).`);
	}
};

main();
