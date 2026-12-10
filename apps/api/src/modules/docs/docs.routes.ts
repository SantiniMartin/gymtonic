import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { parse } from 'yaml';
import { mergeOpenApiFragments } from './openapi.merge.js';

/**
 * Los archivos de la documentación viven en apps/api/openapi/. Desde src/modules/docs y desde
 * dist/modules/docs la ruta relativa es la misma, así que sirve en desarrollo y en producción.
 */
const SPEC_DIR = fileURLToPath(new URL('../../../openapi/', import.meta.url));

/** base.yaml va primero (define la info general y el orden de las etiquetas); el resto, por nombre. */
function bySpecOrder(a: string, b: string): number {
  if (a === 'base.yaml') return -1;
  if (b === 'base.yaml') return 1;
  return a.localeCompare(b);
}

/**
 * Lee todos los .yaml de la carpeta de documentación y los une en un solo documento OpenAPI.
 * Si falta un archivo, está mal escrito o dos archivos definen lo mismo, lanza un error.
 */
export function loadOpenApiSpec(dir: string = SPEC_DIR): Record<string, unknown> {
  const files = readdirSync(dir)
    .filter((file) => file.endsWith('.yaml'))
    .sort(bySpecOrder);

  return mergeOpenApiFragments(
    files.map((name) => ({ name, content: parse(readFileSync(join(dir, name), 'utf8')) })),
  );
}

/**
 * Documentación de la API:
 * - GET /docs               → interfaz Swagger UI
 * - GET /docs/openapi.json  → especificación OpenAPI en JSON
 *
 * La especificación se arma al crear el router: si hay un error, la API no arranca.
 */
export function createDocsRouter(): Router {
  const spec = loadOpenApiSpec();

  const router = Router();
  router.get('/openapi.json', (_req, res) => {
    res.json(spec);
  });
  router.use('/', swaggerUi.serve, swaggerUi.setup(spec, { customSiteTitle: 'Gym Tonic · API' }));
  return router;
}
