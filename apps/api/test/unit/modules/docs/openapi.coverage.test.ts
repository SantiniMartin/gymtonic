import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadOpenApiSpec } from '../../../../src/modules/docs/docs.routes.js';

const SRC_DIR = fileURLToPath(new URL('../../../../src/', import.meta.url));
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

/** "/users/:id" → "/users/{id}" */
function toOpenApiPath(path: string): string {
  return path.replace(/:(\w+)/g, '{$1}');
}

/**
 * Endpoints que existen en el código: el prefijo con que `routes.ts` monta cada router
 * más la ruta de cada llamada get/post/put/patch/delete de los archivos `*.routes.ts`.
 */
function readImplementedOperations(): string[] {
  const routesFile = readFileSync(join(SRC_DIR, 'routes.ts'), 'utf8');
  const mounts = new Map<string, string>();
  for (const match of routesFile.matchAll(/apiRouter\.use\(\s*'([^']+)'\s*,\s*(\w+)\s*\)/g)) {
    mounts.set(match[2]!, match[1]!);
  }

  const operations: string[] = [];
  const files = readdirSync(join(SRC_DIR, 'modules'), { recursive: true }) as string[];

  for (const file of files.filter((name) => name.endsWith('.routes.ts'))) {
    const text = readFileSync(join(SRC_DIR, 'modules', file), 'utf8');
    for (const match of text.matchAll(/(\w+Router)\.(get|post|put|patch|delete)\(\s*'([^']*)'/g)) {
      const [, routerName, method, path] = match;
      const prefix = mounts.get(routerName!);
      if (prefix === undefined) {
        throw new Error(`${file}: el router "${routerName}" no está montado en routes.ts`);
      }
      const fullPath = path === '/' ? prefix : `${prefix}${path}`;
      operations.push(`${method!.toUpperCase()} ${toOpenApiPath(fullPath)}`);
    }
  }

  return operations.sort();
}

/** Endpoints que están documentados en los archivos de apps/api/openapi. */
function readDocumentedOperations(spec: any): string[] {
  return Object.entries(spec.paths as Record<string, Record<string, unknown>>)
    .flatMap(([path, item]) =>
      METHODS.filter((method) => method in item).map((method) => `${method.toUpperCase()} ${path}`),
    )
    .sort();
}

/** Todas las referencias `$ref` del documento (sin el `#/`). */
function readRefs(spec: unknown): string[] {
  const text = JSON.stringify(spec);
  return [...text.matchAll(/"\$ref":"#\/([^"]+)"/g)].map((match) => match[1]!);
}

function refResolves(spec: any, ref: string): boolean {
  let node: any = spec;
  for (const part of ref.split('/')) node = node?.[part];
  return node !== undefined;
}

describe('Documentación OpenAPI', () => {
  const spec = loadOpenApiSpec() as any;

  it('documenta todos los endpoints de la API y ninguno que no exista', () => {
    const implemented = readImplementedOperations();
    const documented = readDocumentedOperations(spec);

    expect(
      implemented.filter((operation) => !documented.includes(operation)),
      'Endpoints sin documentar',
    ).toEqual([]);
    expect(
      documented.filter((operation) => !implemented.includes(operation)),
      'Endpoints documentados que no existen',
    ).toEqual([]);
    expect(implemented.length).toBeGreaterThan(0);
  });

  it('cada endpoint tiene resumen, una etiqueta declarada y respuestas', () => {
    const declaredTags = new Set((spec.tags as { name: string }[]).map((tag) => tag.name));
    const problems: string[] = [];

    for (const [path, item] of Object.entries(spec.paths as Record<string, any>)) {
      for (const method of METHODS.filter((name) => name in item)) {
        const operation = item[method];
        const label = `${method.toUpperCase()} ${path}`;

        if (typeof operation.summary !== 'string' || operation.summary.trim() === '') {
          problems.push(`${label}: falta el resumen (summary)`);
        }
        if (!Array.isArray(operation.tags) || operation.tags.length === 0) {
          problems.push(`${label}: falta la etiqueta (tags)`);
        } else {
          for (const tag of operation.tags) {
            if (!declaredTags.has(tag))
              problems.push(`${label}: la etiqueta "${tag}" no está declarada`);
          }
        }
        if (!operation.responses || Object.keys(operation.responses).length === 0) {
          problems.push(`${label}: faltan las respuestas (responses)`);
        }
      }
    }

    expect(problems).toEqual([]);
  });

  it('todas las referencias $ref apuntan a algo que existe', () => {
    const broken = [...new Set(readRefs(spec))].filter((ref) => !refResolves(spec, ref));
    expect(broken).toEqual([]);
  });

  it('declara la autenticación Bearer y la usa por defecto', () => {
    expect(spec.components.securitySchemes.bearerAuth).toMatchObject({
      type: 'http',
      scheme: 'bearer',
    });
    expect(spec.security).toEqual([{ bearerAuth: [] }]);
  });
});
