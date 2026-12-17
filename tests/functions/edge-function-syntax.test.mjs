// Syntax-only guard for Supabase Edge Function TypeScript files.
// The app tsconfig does not necessarily include supabase/functions, so a
// malformed Edge Function can otherwise slip through the frontend build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

function collectTypeScriptFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...collectTypeScriptFiles(path));
    else if (entry.isFile() && path.endsWith('.ts')) files.push(path);
  }
  return files;
}

test('all Supabase Edge Function TypeScript files parse without syntax errors', () => {
  const root = new URL('../../supabase/functions/', import.meta.url);
  const directory = decodeURIComponent(root.pathname);
  const files = collectTypeScriptFiles(directory);
  assert.ok(files.length > 0, 'expected to discover Supabase Edge Function TypeScript files');

  const failures = [];
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const result = ts.transpileModule(source, {
      fileName: file,
      reportDiagnostics: true,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        isolatedModules: true,
      },
    });
    for (const diagnostic of result.diagnostics ?? []) {
      if (diagnostic.category !== ts.DiagnosticCategory.Error) continue;
      const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\\n');
      failures.push(`${file}: ${message}`);
    }
  }
  assert.deepEqual(failures, [], failures.join('\n'));
});
