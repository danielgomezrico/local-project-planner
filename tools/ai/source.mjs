import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const KINDS = { '.tsx': ts.ScriptKind.TSX, '.mjs': ts.ScriptKind.JS, '.js': ts.ScriptKind.JS };
const parsed = new Map();

export function listFiles(globs, except = []) {
  const shown = execFileSync('git', ['ls-files', '-z', '-c', '-o', '--exclude-standard'], {
    encoding: 'utf8'
  });
  const names = [...new Set(shown.split('\0').filter(Boolean))].sort();
  const isIn = (name, list) => list.some((glob) => path.matchesGlob(name, glob));
  return names.filter((name) => isIn(name, globs) && !isIn(name, except) && existsSync(name));
}

export function treeOf(file) {
  if (!parsed.has(file)) {
    const kind = KINDS[path.extname(file)] ?? ts.ScriptKind.TS;
    const text = readFileSync(file, 'utf8');
    parsed.set(file, ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind));
  }
  return parsed.get(file);
}

export function nodesOf(root) {
  const found = [];
  const visit = (node) => {
    found.push(node);
    ts.forEachChild(node, visit);
  };
  visit(root);
  return found;
}

export const lineOf = (tree, position) => tree.getLineAndCharacterOfPosition(position).line + 1;

export function importsOf(file) {
  const tree = treeOf(file);
  const isLoad = (node) =>
    ts.isCallExpression(node) &&
    (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      node.expression.getText() === 'require');
  return nodesOf(tree)
    .map((node) => {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier;
      if (ts.isImportTypeNode(node)) return node.argument.literal;
      return isLoad(node) ? node.arguments[0] : undefined;
    })
    .filter((name) => name && ts.isStringLiteralLike(name))
    .map((name) => ({ name: name.text, line: lineOf(tree, name.getStart()) }));
}

export function commentsOf(file) {
  const tree = treeOf(file);
  const text = tree.text;
  const starts = new Map();
  const add = (ranges) => {
    for (const { pos, end } of ranges ?? []) starts.set(pos, text.slice(pos, end));
  };
  for (const node of nodesOf(tree)) {
    if (node.kind === ts.SyntaxKind.JsxText) continue;
    if (node.getChildCount() && !ts.isJsxExpression(node)) continue;
    add(ts.getLeadingCommentRanges(text, node.getFullStart()));
    add(ts.getTrailingCommentRanges(text, node.getEnd()));
  }
  for (const node of nodesOf(tree).flatMap((each) => each.getChildren())) {
    if (node.kind === ts.SyntaxKind.JsxText || node.getChildCount()) continue;
    add(ts.getLeadingCommentRanges(text, node.getFullStart()));
  }
  return [...starts].map(([position, comment]) => ({ comment, line: lineOf(tree, position) }));
}

export function finish(findings) {
  const only = process.argv.slice(2).filter((name) => !name.startsWith('--'));
  const shown = only.length
    ? findings.filter((finding) => only.some((file) => finding.startsWith(`${file}:`)))
    : findings;
  console.log(shown.length ? shown.join('\n') : 'Nothing found.');
  process.exitCode = shown.length ? 1 : 0;
}
