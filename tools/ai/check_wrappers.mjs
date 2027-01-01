import { finish, importsOf, listFiles } from './source.mjs';

const FRAMEWORK = /^(?:react|react-dom)(?:\/|$)/;
const OWN = /^(?:\.|@local-project-planner\/)/;
const isBuiltIn = (name) => name.startsWith('node:') && name !== 'node:child_process';

const findings = listFiles(['packages/*/src/**/*.{ts,tsx}'], ['**/adapters/**']).flatMap((file) =>
  importsOf(file)
    .filter(({ name }) => !OWN.test(name) && !FRAMEWORK.test(name) && !isBuiltIn(name))
    .map(({ name, line }) => `${file}:${line}: ${name}: only a file in adapters/ imports a library`)
);
finish(findings);
