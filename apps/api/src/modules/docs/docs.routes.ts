import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { parse } from 'yaml';

/**
 * `openapi.yaml` vive en la raíz de apps/api. Desde src/modules/docs y desde
 * dist/modules/docs la ruta relativa es la misma, así que sirve en desarrollo y en producción.
 */
const SPEC_PATH = fileURLToPath(new URL('../../../openapi.yaml', import.meta.url));

/**
 * Documentación de la API:
 * - GET /docs               → interfaz Swagger UI
 * - GET /docs/openapi.json  → especificación OpenAPI en JSON
 *
 * Lee y valida el yaml al crearse: si falta o está mal escrito, la API no arranca.
 */
export function createDocsRouter(): Router {
  const spec = parse(readFileSync(SPEC_PATH, 'utf8')) as Record<string, unknown>;

  const router = Router();
  router.get('/openapi.json', (_req, res) => {
    res.json(spec);
  });
  router.use('/', swaggerUi.serve, swaggerUi.setup(spec, { customSiteTitle: 'Gym Tonic · API' }));
  return router;
}
