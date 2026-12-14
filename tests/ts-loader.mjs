import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('.') && !extname(specifier)) {
    try {
      return await nextResolve(`${specifier}.ts`, context);
    } catch {
      try {
        return await nextResolve(`${specifier}.tsx`, context);
      } catch {
        // Let Node report the original resolution error below.
      }
    }
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (!url.endsWith('.ts') && !url.endsWith('.tsx')) return nextLoad(url, context);

  let source = await readFile(fileURLToPath(url), 'utf8');
  if (url.endsWith('/listenApi.ts')) {
    source = source.replace(
      'import.meta.env.VITE_API_BASE_URL as string | undefined',
      'undefined',
    );
  }

  return {
    format: 'module',
    source: ts.transpileModule(source, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2023,
        module: ts.ModuleKind.ESNext,
        verbatimModuleSyntax: true,
      jsx: ts.JsxEmit.ReactJSX,
      },
      fileName: fileURLToPath(url),
    }).outputText,
    shortCircuit: true,
  };
}
