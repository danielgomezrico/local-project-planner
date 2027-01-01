import path from 'node:path';
import ts from 'typescript';
import { finish, importsOf, lineOf, listFiles, nodesOf, treeOf } from './source.mjs';

const TESTS = ['packages/**/*.test.{ts,tsx}', 'scripts/**/*.test.mjs'];
const SCENARIOS = ['packages/*/test/e2e/**/*.test.ts'];
const ENTITIES = [
  ['projectId', 'statusCategory'],
  ['sourceUid', 'targetUid'],
  ['sourceKind', 'lastSyncedAt'],
  ['generatedAt', 'revision']
];
const RAW_ACCESS = new Set(['document', 'window', 'screen', 'fetch', 'querySelector']);

const at = (file, node) => `${file}:${lineOf(treeOf(file), node.getStart())}`;
const callsOf = (file) => nodesOf(treeOf(file)).filter(ts.isCallExpression);
const namesOf = (file) =>
  new Set(
    nodesOf(treeOf(file))
      .filter(ts.isIdentifier)
      .map((node) => node.text)
  );

function isGiven(node) {
  for (let outer = node.parent; outer; outer = outer.parent) {
    if (
      ts.isCallExpression(outer) &&
      /^(?:WorkspaceMother\.|expect)/.test(outer.expression.getText())
    )
      return true;
    if (ts.isBlock(outer)) return false;
  }
  return false;
}

function mothers() {
  return listFiles(TESTS).flatMap((file) =>
    nodesOf(treeOf(file))
      .filter(ts.isObjectLiteralExpression)
      .filter((literal) => {
        const keys = new Set(literal.properties.map((property) => property.name?.getText()));
        return ENTITIES.some((entity) => entity.every((key) => keys.has(key))) && !isGiven(literal);
      })
      .map((literal) => `${at(file, literal)}: build it with WorkspaceMother`)
  );
}

function subject() {
  return listFiles(TESTS).flatMap((file) => {
    const made = nodesOf(treeOf(file)).filter(
      (node) => ts.isFunctionDeclaration(node) && node.name?.text === 'subject'
    );
    const isCalled = callsOf(file).some((call) => call.expression.getText() === 'subject');
    if (made.length === 1 && isCalled) return [];
    return [`${file}:1: one function subject() makes what this file tests`];
  });
}

function property() {
  const proven = new Set(
    listFiles(['packages/shared/test/**/*.test.ts'])
      .filter((file) => callsOf(file).some((call) => call.expression.getText() === 'fc.assert'))
      .flatMap((file) => [...namesOf(file)])
  );
  return listFiles(['packages/shared/src/*.ts'])
    .map((file) => ({
      file,
      rules: treeOf(file).statements.filter(
        (node) =>
          ts.isFunctionDeclaration(node) &&
          node.parameters.length > 0 &&
          node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
      )
    }))
    .filter(({ rules }) => rules.length > 0 && !rules.some(({ name }) => proven.has(name.text)))
    .map(
      ({ file, rules }) => `${at(file, rules[0])}: no fast-check property uses a rule of this file`
    );
}

function robots() {
  const isPage = (file) => treeOf(file).text.startsWith('// @vitest-environment');
  const files = new Set([...listFiles(SCENARIOS), ...listFiles(TESTS).filter(isPage)]);
  return [...files].flatMap((file) => {
    const hasRobot = importsOf(file).some(({ name }) => name.includes('/robots/'));
    const raw = callsOf(file)
      .filter((call) => /^(?:it|test)(?:\.each\b.*)?$/s.test(call.expression.getText()))
      .flatMap((call) => nodesOf(call))
      .filter((node) => ts.isIdentifier(node) && RAW_ACCESS.has(node.text));
    return [
      ...(hasRobot ? [] : [`${file}:1: a scenario goes through a robot in robots/`]),
      ...raw.map((node) => `${at(file, node)}: ${node.text}: only the robot touches the page`)
    ];
  });
}

function modes() {
  return listFiles(SCENARIOS)
    .filter((file) => {
      const text = treeOf(file).text;
      return !['process.env.E2E_MODE', 'createMockDriver(', 'createRealDriver('].every((part) =>
        text.includes(part)
      );
    })
    .map((file) => `${file}:1: the same scenario runs with E2E_MODE=mock and E2E_MODE=real`);
}

function light() {
  const isFixed = (node) => node && ts.isNumericLiteral(node) && node.text !== '0';
  const ports = listFiles(TESTS).flatMap((file) =>
    nodesOf(treeOf(file))
      .filter(
        (node) =>
          (ts.isPropertyAssignment(node) &&
            node.name.getText() === 'port' &&
            isFixed(node.initializer)) ||
          (ts.isCallExpression(node) &&
            /\.listen$/.test(node.expression.getText()) &&
            isFixed(node.arguments[0]))
      )
      .map((node) => `${at(file, node)}: a fixed port: use 0`)
  );
  const folders = listFiles(SCENARIOS)
    .filter((file) => !namesOf(file).has('mkdtemp'))
    .map((file) => `${file}:1: a scenario has a folder of its own, from mkdtemp`);
  return [...ports, ...folders];
}

const checks = { mothers, subject, property, robots, modes, light };
const check = checks[process.argv[2]?.slice(2)];
if (!check)
  throw new Error(`usage: ${path.basename(process.argv[1])} --${Object.keys(checks).join('|--')}`);
finish(check());
