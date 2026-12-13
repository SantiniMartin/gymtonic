import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** Carga la app de nuevo con otras variables de entorno (la configuración se lee al importar). */
async function loadApp(env: Record<string, string>) {
  vi.resetModules();
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  const { createApp } = await import('../../../../src/app.js');
  return createApp();
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Documentación (integración con supertest)', () => {
  it('GET /api/docs/openapi.json devuelve la especificación OpenAPI sin necesidad de token', async () => {
    const app = await loadApp({});

    const res = await request(app).get('/api/docs/openapi.json');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.body.info.title).toBe('API de Gym Tonic');
    expect(res.body.paths['/auth/login']).toBeDefined();
    expect(Object.keys(res.body.paths).length).toBeGreaterThan(50);
  }, 20_000);

  it('GET /api/docs sirve la interfaz de Swagger UI', async () => {
    const app = await loadApp({});

    const res = await request(app).get('/api/docs/');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('swagger-ui');
  }, 20_000);

  it('en producción la documentación queda apagada por defecto', async () => {
    const app = await loadApp({ NODE_ENV: 'production', DOCS_ENABLED: '' });

    const spec = await request(app).get('/api/docs/openapi.json');
    const ui = await request(app).get('/api/docs/');

    expect(spec.status).toBe(404);
    expect(ui.status).toBe(404);
  }, 20_000);

  it('con DOCS_ENABLED=false se apaga aunque no sea producción', async () => {
    const app = await loadApp({ DOCS_ENABLED: 'false' });

    const res = await request(app).get('/api/docs/openapi.json');

    expect(res.status).toBe(404);
  }, 20_000);

  it('en producción se puede encender con DOCS_ENABLED=true', async () => {
    const app = await loadApp({ NODE_ENV: 'production', DOCS_ENABLED: 'true' });

    const res = await request(app).get('/api/docs/openapi.json');

    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
  }, 20_000);
});
