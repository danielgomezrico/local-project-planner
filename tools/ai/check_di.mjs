import ts from 'typescript';
import { finish, lineOf, listFiles, nodesOf, treeOf } from './source.mjs';

const ADAPTERS = ['packages/*/src/**/adapters/**/*.{ts,tsx}'];
const WIRING = [
  'packages/web/src/wiring/**',
  'packages/web/src/main.tsx',
  'packages/server/src/*.ts'
];

const classes = new Set(
  listFiles(ADAPTERS)
    .flatMap((file) => nodesOf(treeOf(file)))
    .filter((node) => ts.isClassDeclaration(node) && node.name)
    .map((node) => node.name.text)
);

const findings = listFiles(['packages/*/src/**/*.{ts,tsx}'], [...ADAPTERS, ...WIRING]).flatMap(
  (file) =>
    nodesOf(treeOf(file))
      .filter((node) => ts.isNewExpression(node) && classes.has(node.expression.getText()))
      .map((node) => {
        const line = lineOf(treeOf(file), node.getStart());
        return `${file}:${line}: ${node.expression.getText()}: only the wiring makes an adapter`;
      })
);
finish(findings);
