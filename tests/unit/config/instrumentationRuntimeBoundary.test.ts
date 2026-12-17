import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import ts from "typescript";

/**
 * Next.js compiles instrumentation.ts for the Edge runtime as well as Node.js.
 * An import outside the Node.js branch is bundled for Edge, where `node:`
 * modules do not exist, and every page of the development server then fails.
 */
function importsOutsideNodeBranch(source: string): string[] {
  const file = ts.createSourceFile("instrumentation.ts", source, ts.ScriptTarget.Latest, true);
  const outside: string[] = [];

  const visit = (node: ts.Node, insideNodeBranch: boolean): void => {
    if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) outside.push(node.getText(file));
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && !insideNodeBranch) {
      outside.push(node.getText(file));
    }
    if (ts.isIfStatement(node) && node.expression.getText(file) === 'process.env.NEXT_RUNTIME === "nodejs"') {
      visit(node.thenStatement, true);
      if (node.elseStatement) visit(node.elseStatement, insideNodeBranch);
      return;
    }
    ts.forEachChild(node, (child) => visit(child, insideNodeBranch));
  };

  visit(file, false);
  return outside;
}

test("startup validation is imported only in the Node.js runtime branch", () => {
  const source = readFileSync(join(process.cwd(), "instrumentation.ts"), "utf8");
  assert.match(source, /import\("@\/lib\/config\/runtimeConfig"\)/);
  assert.deepEqual(importsOutsideNodeBranch(source), []);
});

test("an early return is not accepted as a runtime boundary", () => {
  const source = `export async function register() {
    if (process.env.NEXT_RUNTIME !== "nodejs") return;
    await import("@/lib/config/runtimeConfigFingerprint");
  }`;
  assert.deepEqual(importsOutsideNodeBranch(source), ['import("@/lib/config/runtimeConfigFingerprint")']);
});
