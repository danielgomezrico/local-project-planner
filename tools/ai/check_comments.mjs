import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { commentsOf, finish, listFiles } from './source.mjs';

const ENGINES = [
  'tools/ai/rules/**',
  'tools/ai/specs/**',
  'tools/ai/ignores.py',
  'tools/ai/graph_files.py'
];
const PYTHON = `
import json, sys, tokenize
found = []
for name in sys.argv[1:]:
    with open(name, "rb") as file:
        found += [[name, t.start[0], t.string] for t in tokenize.tokenize(file.readline) if t.type == tokenize.COMMENT]
print(json.dumps(found))
`;
const PINNED = /uses:\s*\S+@[0-9a-f]{40} # v[\d.]+$/;

const inCode = listFiles([
  'packages/**/*.{ts,tsx,mjs}',
  'scripts/**/*.mjs',
  'tools/ai/*.mjs',
  '*.{ts,mjs}'
]).flatMap((file) => commentsOf(file).map(({ comment, line }) => [file, line, comment]));

const pythonFiles = listFiles(['**/*.py'], ENGINES);
const inPython = JSON.parse(
  execFileSync('python3', ['-c', PYTHON, ...pythonFiles], { encoding: 'utf8' })
);

const inScripts = listFiles([
  'scripts/**/*.sh',
  '.githooks/*',
  'Makefile',
  '.github/**/*.yml',
  '*.yaml'
]).flatMap((file) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .map((text, index) => [file, index + 1, PINNED.test(text) ? '' : text])
    .map(([name, line, text]) => [name, line, /(?:^|\s)(#(?![#{]).*)$/.exec(text)?.[1]])
    .filter(([name, , comment]) => comment && !(name === 'Makefile' && comment.includes('## ')))
);

finish(
  [...inCode, ...inPython, ...inScripts]
    .filter(
      ([, line, comment]) => !(line === 1 && /^(?:#!|\/\/ @vitest-environment )/.test(comment))
    )
    .map(
      ([file, line, comment]) =>
        `${file}:${line}: no comments: ${comment.split('\n')[0].slice(0, 60)}`
    )
);
