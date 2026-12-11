import { expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

const sourceDir = resolve(import.meta.dir, '../src');
const adapterEntries = new Map([
  ['runtime/bun', 'main.bun'],
  ['runtime/node', 'main.node']
]);
const entryPoints = new Set(adapterEntries.values());
const runtimeModules = /^(?:bun$|bun:|hono\/(?:bun|cloudflare-workers)(?:\/|$)|@hono\/node-server|@hono\/node-ws(?:\/|$)|ws(?:\/|$))/;
const runtimeMetaFields = new Set(['dir', 'main', 'path']);

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.[cm]?[jt]sx?$/.test(entry.name) ? [path] : [];
  });
}

function sourcePath(path: string) {
  return relative(sourceDir, path).split(sep).join('/');
}

function literalText(node: ts.Node | undefined) {
  return node && ts.isStringLiteralLike(node) ? node.text : undefined;
}

function moduleSpecifier(node: ts.Node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return literalText(node.moduleSpecifier);
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) return literalText(node.argument.literal);
  if (ts.isExternalModuleReference(node)) return literalText(node.expression);
  if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
    (ts.isIdentifier(node.expression) && node.expression.text === 'require'))) {
    return literalText(node.arguments[0]);
  }
}

function isImportMeta(node: ts.Node | undefined) {
  while (node && (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) ||
    ts.isTypeAssertionExpression(node) || ts.isNonNullExpression(node) || ts.isSatisfiesExpression(node))) {
    node = node.expression;
  }
  return node && ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword;
}

function violations(file: string, code: string) {
  const path = sourcePath(file);
  const stem = path.slice(0, -3);
  const adapter = path.endsWith('.ts') && (adapterEntries.has(stem) || entryPoints.has(stem));
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
  const found = new Set<string>();

  function checkMetaField(field: string | undefined) {
    if (field && runtimeMetaFields.has(field)) found.add(`import.meta.${field}`);
  }

  function visit(node: ts.Node) {
    const specifier = moduleSpecifier(node);
    if (specifier) {
      if (!adapter && runtimeModules.test(specifier)) found.add(`import ${specifier}`);
      if (specifier.startsWith('.')) {
        const target = sourcePath(resolve(dirname(file), specifier)).replace(/\.[cm]?[jt]sx?$/, '');
        const entry = adapterEntries.get(target);
        if (entryPoints.has(target) || (entry && path !== `${entry}.ts`)) found.add(`import ${specifier}`);
      }
    }

    if (!adapter) {
      if (ts.isIdentifier(node) && node.text === 'Bun') found.add('Bun');
      if (ts.isElementAccessExpression(node) && literalText(node.argumentExpression) === 'Bun') found.add('Bun');
      if (ts.isComputedPropertyName(node) && literalText(node.expression) === 'Bun') found.add('Bun');
      if (ts.isBindingElement(node) && literalText(node.propertyName) === 'Bun') found.add('Bun');

      if (ts.isPropertyAccessExpression(node) && isImportMeta(node.expression)) checkMetaField(node.name.text);
      if (ts.isElementAccessExpression(node) && isImportMeta(node.expression)) checkMetaField(literalText(node.argumentExpression));
      if (ts.isVariableDeclaration(node) && isImportMeta(node.initializer) && ts.isObjectBindingPattern(node.name)) {
        for (const element of node.name.elements) {
          const key = element.propertyName ?? element.name;
          if (ts.isIdentifier(key)) checkMetaField(key.text);
          else if (ts.isComputedPropertyName(key)) checkMetaField(literalText(key.expression));
          else checkMetaField(literalText(key));
        }
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(source);
  return [...found].map((violation) => `${path}: ${violation}`);
}

test('runtime-specific APIs stay in the entry points and adapters', () => {
  expect(files(sourceDir).sort().flatMap((file) => violations(file, readFileSync(file, 'utf8')))).toEqual([]);
});

test('shared code cannot import an adapter or hide import.meta behind parentheses', () => {
  const code = [
    "import { createBunRuntime } from './runtime/bun.ts';",
    "const main = (import.meta as ImportMeta)['main'];",
    "const dir = (import.meta).dir;"
  ].join('\n');

  expect(violations(join(sourceDir, 'main.ts'), code)).toEqual([
    'main.ts: import ./runtime/bun.ts',
    'main.ts: import.meta.main',
    'main.ts: import.meta.dir'
  ]);
});
