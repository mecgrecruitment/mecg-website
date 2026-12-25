import assert from "node:assert/strict";
import { relative, resolve, sep } from "node:path";
import test from "node:test";
import ts from "typescript";

function isClientModule(source) {
  for (const statement of source.statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) break;
    if (statement.expression.text === "use client") return true;
  }
  return false;
}

test("App Router server modules do not call client exports", () => {
  const configPath = resolve("tsconfig.json");
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  assert.equal(config.error, undefined);
  const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, process.cwd());
  const src = resolve("src") + sep;
  const app = resolve("src/app");
  const entryPoints = ts.sys.readDirectory(app, [".ts", ".tsx", ".js", ".jsx"])
    .filter((file) => /[/\\](page|layout|template|default|loading|not-found|route)\.[jt]sx?$/.test(file));
  assert.ok(entryPoints.length > 0, "Expected App Router entry points");
  // Only src files matter here. Leaving packages and the standard library unresolved
  // skips parsing about 1,000 declaration files on every build.
  const checkOptions = { ...options, noLib: true, types: [], incremental: false };
  const host = ts.createCompilerHost(checkOptions);
  const cache = ts.createModuleResolutionCache(process.cwd(), (name) => name, checkOptions);
  host.resolveModuleNameLiterals = (literals, containingFile) => literals.map(({ text }) =>
    /^(\.|@\/)/.test(text)
      ? ts.resolveModuleName(text, containingFile, checkOptions, ts.sys, cache)
      : { resolvedModule: undefined });
  const program = ts.createProgram(entryPoints, checkOptions, host);
  const checker = program.getTypeChecker();
  const visited = new Set();
  const invalidCalls = [];

  function moduleSource(specifier) {
    return checker.getSymbolAtLocation(specifier)?.declarations?.find(ts.isSourceFile);
  }

  function visitServerModule(source) {
    if (!source || !source.fileName.startsWith(src) || visited.has(source)) return;
    visited.add(source);
    if (isClientModule(source)) return;

    const clientBindings = new Set();
    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
      const clause = statement.importClause;
      if (statement.isTypeOnly || clause?.isTypeOnly || !statement.moduleSpecifier) continue;
      const dependency = moduleSource(statement.moduleSpecifier);
      visitServerModule(dependency);

      const bindings = clause?.namedBindings;
      const identifiers = [
        clause?.name,
        ...(bindings && ts.isNamedImports(bindings)
          ? bindings.elements.filter((element) => !element.isTypeOnly).map((element) => element.name)
          : [bindings?.name]),
      ];
      for (const identifier of identifiers.filter(Boolean)) {
        const symbol = checker.getSymbolAtLocation(identifier);
        if (!symbol) continue;
        const original = checker.getAliasedSymbol(symbol).declarations?.[0]?.getSourceFile();
        if ((dependency && isClientModule(dependency)) || (original && isClientModule(original))) {
          clientBindings.add(symbol);
        }
      }
    }

    function visit(node) {
      if (ts.isCallExpression(node)) {
        let target = node.expression;
        if (ts.isPropertyAccessExpression(target) || ts.isElementAccessExpression(target)) {
          target = target.expression;
        }
        if (ts.isIdentifier(target) && clientBindings.has(checker.getSymbolAtLocation(target))) {
          const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
          invalidCalls.push(`${relative(process.cwd(), source.fileName)}:${line + 1} calls ${node.expression.getText(source)}`);
        }
      }
      ts.forEachChild(node, visit);
    }
    if (clientBindings.size) visit(source);
  }

  for (const entry of entryPoints) visitServerModule(program.getSourceFile(entry));
  assert.deepEqual(invalidCalls, [], "Move shared helpers out of client modules, and render Client Components as JSX.");
});
