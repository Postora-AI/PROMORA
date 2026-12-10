import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as ts from "typescript";

const sources = [
  "supabase/functions/meta-insights-sync/index.ts",
  "supabase/functions/meta-insights-scheduler/index.ts",
];

for (const sourcePath of sources) {
  test(`Edge Function TypeScript syntax: ${sourcePath}`, () => {
    const source = readFileSync(new URL(`../../${sourcePath}`, import.meta.url), "utf8");
    const result = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
      reportDiagnostics: true,
      fileName: sourcePath,
    });
    const errors = (result.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error);
    assert.deepEqual(errors.map(d => ts.flattenDiagnosticMessageText(d.messageText, "\n")), []);
  });
}
