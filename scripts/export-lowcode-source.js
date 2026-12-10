/**
 * Exports the low-code source of the OutSystemsDataGrid module from a running
 * Service Studio through its local MCP server (read tools only; nothing in the
 * module is changed). The output folder is the input of generate-lowcode.js
 * and is NOT meant to be committed: it holds private elements and ids.
 *
 *   node scripts/export-lowcode-source.js --out <dir> [--module OutSystemsDataGrid] [--sample OutSystemsDataGridSample]
 *
 * Requirements:
 *   - Service Studio open, with the module (and the sample, if requested) loaded
 *     and its MCP Server enabled.
 *   - SERVICESTUDIO_MCP_TOKEN: a session token. Without it the script asks
 *     Service Studio for one, which makes Service Studio show an approval dialog.
 *   - SERVICESTUDIO_MCP_URL (optional): defaults to http://127.0.0.1:41820/mcp.
 *
 * Reading about 100 elements takes several minutes: the server answers slowly.
 */
const fs = require('node:fs');
const path = require('node:path');

const MCP_URL = process.env.SERVICESTUDIO_MCP_URL ?? 'http://127.0.0.1:41820/mcp';
const CONCURRENCY = 4;
const ATTEMPTS = 3;
const MAX_PRIVATE_DEPTH = 4;
const CLIENT_NAME = 'outsystems-datagrid lowcode export';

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

const withRetries = async (label, action) => {
	for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
		try {
			return await action();
		} catch (error) {
			if (attempt === ATTEMPTS) {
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

const exportPrivateActions = async (moduleName, dir, publicNames) => {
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
				} catch {
					// an action of another module (for example a System action) cannot be read here; it has no GridAPI call to map
				}
			})
		);
		pending = exported.flatMap(calledActions);
	}
};

// The screens of the sample module show how the blocks and actions are used.
// Only the flows listed are read: the others are navigation and layout.
const exportSample = async (sampleName, dir, flowNames) => {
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
	const screens = flows.flatMap((flow) => flow.Nodes);
	const skipped = [];
	// A sample flow can hold screens, blocks or both: read each node as a
	// screen first and, when no screen has that name, as a block.
	const read = async (name) => {
		const input = { eSpaceName: sampleName, includeJson: 'Never', objectName: name };
		try {
			return await call('getScreen', { input });
		} catch (error) {
			if (!/not found/i.test(error.message)) {
				throw error;
			}
			return call('getWebBlock', { input });
		}
	};
	await runAll(
		screens.map((screen) => async () => {
			try {
				write(dir, `sample/${screen.Name}.txt`, await withRetries(screen.Name, () => read(screen.Name)));
			} catch (error) {
				skipped.push(`${screen.Name} (${error.message.slice(0, 120)})`);
			}
		})
	);
	console.log(`Exported ${screens.length - skipped.length} sample screens and blocks`);
	if (skipped.length > 0) {
		console.log(`Skipped:\n  ${skipped.toSorted((a, b) => a.localeCompare(b)).join('\n  ')}`);
	}
};

const main = async () => {
	const dir = path.resolve(argValue('--out', ''));
	const moduleName = argValue('--module', 'OutSystemsDataGrid');
	if (!argValue('--out')) {
		console.error('Usage: node scripts/export-lowcode-source.js --out <dir> [--module <name>] [--sample <name>]');
		process.exit(2);
	}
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
	await exportPrivateActions(
		moduleName,
		dir,
		actions.map((action) => action.Name)
	);
	console.log(`Exported ${blocks.length} blocks and ${actions.length} actions to ${dir}`);
	const sampleName = argValue('--sample');
	if (sampleName) {
		await exportSample(sampleName, dir, argValue('--sample-flows', 'Sample,API').split(','));
	}
};

main().catch((error) => {
	console.error(error.message);
	process.exit(1);
});
