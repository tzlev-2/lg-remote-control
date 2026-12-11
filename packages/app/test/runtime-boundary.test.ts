import { expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';

const sourceDir = resolve(import.meta.dir, '../src');
const adapters = new Set(['runtime/bun', 'runtime/node', 'main.bun', 'main.node']);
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
  return relative(sourceDir, path).replace(/\.[cm]?[jt]sx?$/, '');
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
  return node && ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword;
}

function violations(file: string) {
  const path = sourcePath(file);
  const adapter = adapters.has(path);
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const found = new Set<string>();

  function checkMetaField(field: string | undefined) {
    if (field && runtimeMetaFields.has(field)) found.add(`import.meta.${field}`);
  }

  function visit(node: ts.Node) {
    const specifier = moduleSpecifier(node);
    if (specifier) {
      if (!adapter && runtimeModules.test(specifier)) found.add(`import ${specifier}`);
      if (specifier.startsWith('.')) {
        const target = sourcePath(resolve(dirname(file), specifier));
        if ((path === 'runtime/bun' && target === 'runtime/node') ||
          (path === 'runtime/node' && target === 'runtime/bun')) found.add(`import ${specifier}`);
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
  return [...found].map((violation) => `${relative(sourceDir, file)}: ${violation}`);
}

test('runtime-specific APIs stay in the entry points and adapters', () => {
  expect(files(sourceDir).sort().flatMap(violations)).toEqual([]);
});
