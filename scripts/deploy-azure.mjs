#!/usr/bin/env node
/**
 * Actualiza las Container Apps de Azure con las últimas imágenes publicadas en GHCR.
 * Uso: pnpm deploy:azure [web|api|all]   (por defecto: all)
 *
 * Requiere Azure CLI con sesión iniciada (`az login`). Las imágenes las publican los workflows
 * deploy-api.yml y deploy-web.yml al hacer push a `develop`.
 */
import { execFileSync } from 'node:child_process';

const RESOURCE_GROUP = process.env.AZURE_RESOURCE_GROUP ?? 'rg-gymtonic';
const REGISTRY = process.env.IMAGE_REGISTRY ?? 'ghcr.io/santinimartin';

const TARGETS = {
  api: {
    app: process.env.AZURE_CONTAINER_APP_NAME ?? 'gymtonic-api',
    image: `${REGISTRY}/gymtonic-api:latest`,
    healthPath: '/api/health/ready',
  },
  web: {
    app: process.env.AZURE_WEB_CONTAINER_APP_NAME ?? 'gymtonic-web',
    image: `${REGISTRY}/gymtonic-web:latest`,
    healthPath: '/login',
  },
};

const requested = process.argv[2] ?? 'all';
if (!['all', ...Object.keys(TARGETS)].includes(requested)) {
  console.error(`Destino inválido "${requested}". Usá: web, api o all.`);
  process.exit(1);
}
// La API primero: el web depende de ella a través del proxy /api/*.
const selected = requested === 'all' ? ['api', 'web'] : [requested];

// En Windows `az` es un .cmd, por eso se ejecuta a través del shell.
function az(args) {
  return execFileSync('az', args, {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    stdio: ['ignore', 'pipe', 'inherit'],
  }).trim();
}

try {
  az(['account', 'show', '--query', 'name', '-o', 'tsv']);
} catch {
  console.error('No hay sesión de Azure CLI. Ejecutá `az login` y volvé a intentar.');
  process.exit(1);
}

/**
 * Resuelve el digest actual de `<registro>/<imagen>:latest` en GHCR (paquetes públicos).
 * Desplegar por digest evita que Azure reutilice una `:latest` cacheada y sirva código viejo.
 */
async function resolveDigest(image) {
  const [host, ...rest] = image.replace(/:latest$/, '').split('/');
  const repo = rest.join('/');
  const { token } = await (
    await fetch(`https://${host}/token?scope=repository:${repo}:pull`)
  ).json();
  const res = await fetch(`https://${host}/v2/${repo}/manifests/latest`, {
    method: 'HEAD',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: [
        'application/vnd.oci.image.index.v1+json',
        'application/vnd.oci.image.manifest.v1+json',
        'application/vnd.docker.distribution.manifest.v2+json',
        'application/vnd.docker.distribution.manifest.list.v2+json',
      ].join(', '),
    },
  });
  const digest = res.headers.get('docker-content-digest');
  if (!res.ok || !digest)
    throw new Error(`No se pudo resolver el digest de ${image} (${res.status})`);
  return `${host}/${repo}@${digest}`;
}

// Un sufijo único fuerza una revisión nueva, así Azure vuelve a bajar la imagen aunque el tag sea `latest`.
const suffix = `r${new Date().toISOString().replace(/\D/g, '').slice(2, 14)}`;

let failed = false;
for (const key of selected) {
  const { app, image, healthPath } = TARGETS[key];
  try {
    const pinned = await resolveDigest(image);
    console.log(`\n▶ ${key}: ${app} ← ${pinned}`);
    const fqdn = az([
      'containerapp',
      'update',
      '--name',
      app,
      '--resource-group',
      RESOURCE_GROUP,
      '--image',
      pinned,
      '--revision-suffix',
      suffix,
      '--query',
      'properties.configuration.ingress.fqdn',
      '-o',
      'tsv',
    ]);
    const url = `https://${fqdn}${healthPath}`;
    // Con escala a 0 el primer arranque puede tardar; se reintenta unos segundos.
    let status = 0;
    for (let i = 0; i < 12 && status !== 200; i++) {
      try {
        status = (await fetch(url, { signal: AbortSignal.timeout(15_000) })).status;
      } catch {
        status = 0;
      }
      if (status !== 200) await new Promise((r) => setTimeout(r, 5_000));
    }
    if (status === 200) console.log(`✓ ${key} responde 200 en ${url}`);
    else {
      failed = true;
      console.error(`✗ ${key} no respondió 200 en ${url} (último estado: ${status})`);
    }
  } catch {
    failed = true;
    console.error(`✗ Falló la actualización de ${key}.`);
  }
}
process.exit(failed ? 1 : 0);
