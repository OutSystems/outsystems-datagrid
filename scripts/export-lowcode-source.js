/**
 * Exports the low-code source of the OutSystemsDataGrid module from a running
 * Service Studio through its local MCP server (read tools only; nothing in the
 * module is changed). The output folder is the input of generate-lowcode.js
 * and is NOT meant to be committed: it holds private elements and ids.
 *
 *   node scripts/export-lowcode-source.js --out <new dir> [--module OutSystemsDataGrid] [--sample OutSystemsDataGridSample] [--sample-flows Sample,API]
 *
 * Requirements:
 *   - Service Studio open, with the module (and the sample, if requested) loaded
 *     and its MCP Server enabled.
 *   - SERVICESTUDIO_MCP_TOKEN: a session token. Without it the script asks
 *     Service Studio for one, which makes Service Studio show an approval dialog.
 *   - SERVICESTUDIO_MCP_URL (optional): defaults to http://127.0.0.1:41820/mcp.
 *   - --out must be a new or empty folder, so no file of an earlier export is
 *     ever mixed into this one.
 *
 * The server answers slowly (about 30 s per element; 4 run in parallel): a
 * module and its sample take tens of minutes. The run fails (exit code 1) when
 * any element could not be read, after writing what it could. export.json is
 * written last, only when every element was read: the generator refuses a
 * folder without it.
 */
const fs = require('node:fs');
const path = require('node:path');

// ---------------------------------------------------------------------------
// Product settings: the only part that differs between the library repos
// ---------------------------------------------------------------------------

const CLIENT_NAME = 'outsystems-datagrid lowcode export';
const DEFAULT_MODULE = 'OutSystemsDataGrid';
const DEFAULT_SAMPLE_FLOWS = 'Sample,API';

// ---------------------------------------------------------------------------
// Shared: everything below this line is identical in outsystems-charts,
// outsystems-datagrid and outsystems-maps. Change it in one repo and copy it
// to the other two (CONTRIBUTING.md, "Low-code surface").
// ---------------------------------------------------------------------------

const MCP_URL = process.env.SERVICESTUDIO_MCP_URL ?? 'http://127.0.0.1:41820/mcp';
const CONCURRENCY = 4;
const ATTEMPTS = 3;
const MAX_PRIVATE_DEPTH = 4;
const USAGE =
	'Usage: node scripts/export-lowcode-source.js --out <new dir> [--module <name>] [--sample <name>] [--sample-flows <flow,flow,...>]';

const QUERY = `Root { Name Description
  ClientActions { Name Key Public Description InputParameters { Name IsMandatory Description DataType } OutputParameters { Name Description DataType } }
  ServerActions { Name Key Public Description InputParameters { Name IsMandatory Description DataType } OutputParameters { Name Description DataType } }
  MobileFlows { Name Nodes { Name Key Description Public InputParameters { Name IsMandatory Description DataType } Events { Name Description InputParameters { Name IsMandatory Description DataType } } } }
  Structures { Name Key Description Public Attributes { Name DataType IsMandatory Description } }
  Entities { Name Key Public Records { Identifier } } }`;

const argValue = (flag, fallback) => {
	const index = process.argv.indexOf(flag);
	return index === -1 ? fallback : process.argv[index + 1];
};

// "Not found" answers that mean the element does not exist (as a screen, or in
// this module). "OML not found" is different: a transient failure of a fresh
// module snapshot, which must not be taken for a missing element.
const isMissingElement = (error) => /not found/i.test(error.message) && !/OML not found/i.test(error.message);

const sortedList = (items) => [...items].sort((a, b) => a.localeCompare(b)).join('\n  ');

let token = process.env.SERVICESTUDIO_MCP_TOKEN;
let nextId = 1;

const post = async (body) => {
	const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
	if (token) {
		headers.SessionToken = token;
	}
	const response = await fetch(MCP_URL, { method: 'POST', headers, body: JSON.stringify(body) });
	const text = await response.text();
	if (!response.ok) {
		throw new Error(`HTTP ${response.status}: ${text.slice(0, 200)}`);
	}
	const dataLines = text.split('\n').filter((line) => line.startsWith('data:'));
	const payload = dataLines.length > 0 ? dataLines.map((line) => line.slice(5).trim()).join('') : text;
	return payload ? JSON.parse(payload) : {};
};

const call = async (name, args) => {
	const reply = await post({
		jsonrpc: '2.0',
		id: nextId++,
		method: 'tools/call',
		params: { name, arguments: { ...args, sessionToken: token } },
	});
	const text = (reply.result?.content ?? []).map((part) => part.text ?? '').join('');
	if (reply.error || reply.result?.isError) {
		throw new Error(`${name}: ${(reply.error ? JSON.stringify(reply.error) : text).slice(0, 300)}`);
	}
	return text;
};

const connect = async () => {
	await post({
		jsonrpc: '2.0',
		id: nextId++,
		method: 'initialize',
		params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: CLIENT_NAME, version: '1' } },
	});
	await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
	if (!token) {
		console.log('Approve the access request shown in Service Studio...');
		token = (await call('createSessionToken', { clientName: CLIENT_NAME })).trim();
	}
};

// A missing element fails at once: retrying cannot make it appear.
const withRetries = async (label, action) => {
	for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
		try {
			return await action();
		} catch (error) {
			if (attempt === ATTEMPTS || isMissingElement(error)) {
				throw new Error(`${label}: ${error.message}`);
			}
		}
	}
	return undefined;
};

const write = (dir, relative, text) => {
	const file = path.join(dir, relative);
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, text);
};

// Runs the jobs CONCURRENCY at a time. Parallel first calls on a fresh module
// can fail with "OML not found", so the first job runs alone.
const runAll = async (jobs) => {
	const queue = [...jobs];
	if (queue.length > 0) {
		await queue.shift()();
	}
	await Promise.all(
		Array.from({ length: CONCURRENCY }, async () => {
			while (queue.length > 0) {
				await queue.shift()();
			}
		})
	);
};

const unwrapQuery = (text) => {
	const outer = JSON.parse(text);
	return typeof outer.queryResponse === 'string' ? outer.queryResponse : text;
};

const calledActions = (code) =>
	[...code.matchAll(/var \w+ = eSpace\.ClientActions\.Named\("(\w+)"\);/g)].map((match) => match[1]);

// Private actions that the public ones call, followed a few levels deep, so the
// generator can map each public action to the JavaScript API it ends up calling.
// An action of another module (for example a System action) is not in this
// module and is left out; any other failure is reported.
const exportPrivateActions = async (moduleName, dir, publicNames, failures) => {
	const known = new Set(publicNames);
	let pending = publicNames.flatMap((name) =>
		calledActions(fs.readFileSync(path.join(dir, 'actions', `${name}.txt`), 'utf8'))
	);
	for (let depth = 0; depth < MAX_PRIVATE_DEPTH; depth++) {
		const fresh = [...new Set(pending)].filter((name) => !known.has(name));
		if (fresh.length === 0) {
			return;
		}
		fresh.forEach((name) => known.add(name));
		const exported = [];
		await runAll(
			fresh.map((name) => async () => {
				try {
					const text = await withRetries(name, () =>
						call('getClientAction', {
							input: { eSpaceName: moduleName, includeJson: 'Never', objectName: name },
						})
					);
					write(dir, `private-actions/${name}.txt`, text);
					exported.push(text);
				} catch (error) {
					if (!isMissingElement(error)) {
						failures.push(`private action ${name} (${error.message.slice(0, 120)})`);
					}
				}
			})
		);
		pending = exported.flatMap(calledActions);
	}
	// Actions called deeper than the limit are not read, so the generator could
	// miss the JavaScript API they call: fail instead of dropping them.
	const unread = [...new Set(pending)].filter((name) => !known.has(name));
	if (unread.length > 0) {
		failures.push(
			`private actions called more than ${MAX_PRIVATE_DEPTH} levels deep, raise MAX_PRIVATE_DEPTH (${[...unread].sort((a, b) => a.localeCompare(b)).join(', ')})`
		);
	}
};

// The screens and blocks of the sample module show how the library is used.
// Only the flows listed are read: the others are navigation and layout.
const exportSample = async (sampleName, dir, flowNames, failures) => {
	console.log(`Reading ${sampleName}...`);
	const listText = await withRetries('sample list', () =>
		call('runQuery', {
			input: { eSpaceName: sampleName, query: 'Root { Name MobileFlows { Name Nodes { Name } } }' },
		})
	);
	write(dir, 'sample/list.json', unwrapQuery(listText));
	const flows = JSON.parse(unwrapQuery(listText)).data.Root.MobileFlows.filter((flow) =>
		flowNames.includes(flow.Name)
	);
	const nodes = flows.flatMap((flow) => flow.Nodes);
	// A sample flow can hold screens, blocks or both: read each node as a
	// screen first and, when no screen has that name, as a block.
	const read = async (name) => {
		const input = { eSpaceName: sampleName, includeJson: 'Never', objectName: name };
		try {
			return await call('getScreen', { input });
		} catch (error) {
			if (!isMissingElement(error)) {
				throw error;
			}
			return call('getWebBlock', { input });
		}
	};
	let exported = 0;
	await runAll(
		nodes.map((node) => async () => {
			try {
				write(dir, `sample/${node.Name}.txt`, await withRetries(node.Name, () => read(node.Name)));
				exported++;
			} catch (error) {
				failures.push(`sample ${node.Name} (${error.message.slice(0, 120)})`);
			}
		})
	);
	console.log(`Exported ${exported} of ${nodes.length} sample screens and blocks`);
};

// An earlier export left in the folder would be read as part of this one.
const assertFreshFolder = (dir) => {
	if (fs.existsSync(dir) && fs.readdirSync(dir).length > 0) {
		console.error(`${dir} is not empty: pass a new folder (or delete this one) so no earlier export is reused.`);
		process.exit(2);
	}
};

const main = async () => {
	const out = argValue('--out');
	const moduleName = argValue('--module', DEFAULT_MODULE);
	if (!out || !moduleName) {
		console.error(USAGE);
		process.exit(2);
	}
	const dir = path.resolve(out);
	assertFreshFolder(dir);
	await connect();
	console.log(`Reading ${moduleName}...`);
	const queryText = await withRetries('runQuery', () =>
		call('runQuery', { input: { eSpaceName: moduleName, query: QUERY } })
	);
	write(dir, 'query.json', unwrapQuery(queryText));
	write(
		dir,
		'structures.txt',
		await withRetries('getStructures', () =>
			call('getStructures', { input: { eSpaceName: moduleName, includeJson: 'Never' } })
		)
	);
	const root = JSON.parse(unwrapQuery(queryText)).data.Root;
	const blocks = root.MobileFlows.flatMap((flow) => flow.Nodes).filter((node) => node.Public === true);
	const actions = root.ClientActions.filter((action) => action.Public === true);
	const jobs = [
		...blocks.map(
			(block) => async () =>
				write(
					dir,
					`blocks/${block.Name}.txt`,
					await withRetries(block.Name, () =>
						call('getWebBlock', {
							input: { eSpaceName: moduleName, includeJson: 'Never', objectName: block.Name },
						})
					)
				)
		),
		...actions.map(
			(action) => async () =>
				write(
					dir,
					`actions/${action.Name}.txt`,
					await withRetries(action.Name, () =>
						call('getClientAction', {
							input: { eSpaceName: moduleName, includeJson: 'Never', objectName: action.Name },
						})
					)
				)
		),
	];
	await runAll(jobs);
	const failures = [];
	await exportPrivateActions(
		moduleName,
		dir,
		actions.map((action) => action.Name),
		failures
	);
	console.log(`Exported ${blocks.length} blocks and ${actions.length} actions of ${root.Name} to ${dir}`);
	const sampleName = argValue('--sample');
	const sampleFlows = sampleName ? argValue('--sample-flows', DEFAULT_SAMPLE_FLOWS).split(',') : [];
	if (sampleName) {
		await exportSample(sampleName, dir, sampleFlows, failures);
	}
	if (failures.length > 0) {
		console.error(`Not exported, so the export is incomplete:\n  ${sortedList(failures)}`);
		process.exit(1);
	}
	// Written last and only on success: it marks the export as complete and
	// tells the generator which sample flows were read.
	write(dir, 'export.json', `${JSON.stringify({ sampleFlows }, null, '\t')}\n`);
};

main().catch((error) => {
	console.error(error.message);
	process.exit(1);
});
