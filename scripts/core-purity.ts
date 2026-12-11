import { readFileSync } from 'node:fs';
import ts from 'typescript';

const forbidden = new Set([
  'fetch', 'WebSocket', 'XMLHttpRequest', 'setTimeout', 'setInterval', 'setImmediate',
  'Date', 'performance', 'process', 'Buffer', 'Bun', 'console', 'crypto', 'globalThis',
  'window', 'document', 'require', 'async', 'await', 'Promise'
]);

const libraryCore = /^(?:@[\w.-]+\/)?[\w.-]+\/core$/;

export function purityViolations(file: string, allowsLocalImport: (specifier: string) => boolean): string[] {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const violations = new Set<string>();

  function checkDependency(specifier: string) {
    const allowed = specifier.startsWith('.') ? allowsLocalImport(specifier) : libraryCore.test(specifier);
    if (!allowed) violations.add(`import ${specifier}`);
  }

  function visit(node: ts.Node) {
    if (ts.isIdentifier(node) && forbidden.has(node.text)) violations.add(node.text);
    if (node.kind === ts.SyntaxKind.AsyncKeyword) violations.add('async');
    if (ts.isAwaitExpression(node) || (ts.isForOfStatement(node) && node.awaitModifier)) violations.add('await');
    if (ts.isPropertyAccessExpression(node) && node.expression.getText(source) === 'Math' && node.name.text === 'random') {
      violations.add('Math.random');
    }
    if (ts.isElementAccessExpression(node) && node.expression.getText(source) === 'Math' &&
      (ts.isStringLiteral(node.argumentExpression) || ts.isNoSubstitutionTemplateLiteral(node.argumentExpression)) &&
      node.argumentExpression.text === 'random') {
      violations.add('Math.random');
    }
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) checkDependency(node.moduleSpecifier.text);
    }
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
      checkDependency(node.argument.literal.text);
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) violations.add('dynamic import');
    ts.forEachChild(node, visit);
  }

  visit(source);
  return [...violations];
}
