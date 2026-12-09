/**
 * Builds llms-full.txt: llms.txt plus the full text of the documents an agent
 * most needs, so one file is enough context.
 *
 *   node scripts/generate-llms-full.js          write llms-full.txt
 *   node scripts/generate-llms-full.js --check  exit 1 if llms-full.txt is stale
 *
 * The output is derived only from the SOURCES files and is deterministic: no
 * dates and no package version, because the release task bumps the version in
 * a [skip ci] commit without regenerating, which would break --check.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const OUTPUT = path.join(ROOT, 'llms-full.txt');

// Order matters: it is the reading order in the output.
const SOURCES = [
	{ file: '.claude/skills/using-outsystems-data-grid/SKILL.md', type: 'markdown', stripFrontmatter: true },
	{ file: 'CLAUDE.md', type: 'markdown' },
	{ file: 'ARCHITECTURE.md', type: 'markdown' },
	{ file: 'CONTEXT.md', type: 'markdown' },
	{ file: '.github/CONTRIBUTING.md', type: 'markdown' },
	{ file: 'src/OSFramework/DataGrid/Enum/ErrorCodes.ts', type: 'code', lang: 'typescript' },
];

// Hosts that must never appear in a product repository file.
const INTERNAL_HOSTS = ['atlassian.net', 'slack.com', 'figma.com', 'dev.azure.com'];

const readNormalized = (relativePath) =>
	fs.readFileSync(path.join(ROOT, relativePath), 'utf8').replaceAll('\r\n', '\n').trimEnd();

const stripFrontmatter = (text) => text.replace(/^---\n[\s\S]*?\n---\n+/, '');

/** Demote every Markdown heading by `levels`, leaving fenced code untouched. */
const demoteHeadings = (text, levels) => {
	let inFence = false;
	return text
		.split('\n')
		.map((line) => {
			if (/^\s*(```|~~~)/.test(line)) {
				inFence = !inFence;
				return line;
			}
			return !inFence && /^#{1,6}\s/.test(line) ? '#'.repeat(levels) + line : line;
		})
		.join('\n');
};

const renderSource = ({ file, type, lang, stripFrontmatter: strip }) => {
	let body = readNormalized(file);
	if (type === 'code') {
		body = '```' + lang + '\n' + body + '\n```';
	} else {
		body = demoteHeadings(strip ? stripFrontmatter(body) : body, 2);
	}
	return `## Source: ${file}\n\n${body}`;
};

const build = () => {
	const index = readNormalized('llms.txt');
	const parts = [
		index,
		'# Full text (generated)\n\nGenerated from the repository files listed below by scripts/generate-llms-full.js. Do not edit by hand; edit the source files and regenerate.',
		...SOURCES.map(renderSource),
	];
	const output = parts.join('\n\n') + '\n';

	for (const host of INTERNAL_HOSTS) {
		if (output.includes(host)) {
			throw new Error(`Internal host "${host}" found in generated content; remove it from the source files.`);
		}
	}
	return output;
};

const main = () => {
	const output = build();
	if (process.argv.includes('--check')) {
		const current = fs.existsSync(OUTPUT) ? fs.readFileSync(OUTPUT, 'utf8').replaceAll('\r\n', '\n') : '';
		if (current !== output) {
			console.error('llms-full.txt is out of date. Run: npm run llms:generate');
			process.exit(1);
		}
		console.log('llms-full.txt is up to date.');
		return;
	}
	fs.writeFileSync(OUTPUT, output);
	console.log(`Wrote ${path.relative(ROOT, OUTPUT)} (${output.split('\n').length} lines).`);
};

main();
