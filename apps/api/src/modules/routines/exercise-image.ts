import sharp from 'sharp';

const FETCH_TIMEOUT_MS = 5000;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_WIDTH_PX = 240;
const MAX_CACHE_ENTRIES = 200;

// Caché en memoria: url del GIF → PNG ya convertido. Solo se guardan los éxitos.
const cache = new Map<string, Buffer>();

function remember(url: string, png: Buffer): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(url, png);
}

/**
 * Descarga la imagen de un ejercicio (GIF) y devuelve su primer cuadro como PNG,
 * que es lo que pdfkit puede embeber. Si algo falla devuelve null: el PDF se
 * genera igual, solo que sin esa imagen.
 */
export async function getExercisePng(url: string | null): Promise<Buffer | null> {
  if (!url || !url.startsWith('https://')) return null;

  const cached = cache.get(url);
  if (cached) return cached;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) return null;

    const source = Buffer.from(await res.arrayBuffer());
    if (source.length > MAX_IMAGE_BYTES) return null;

    // Por defecto sharp lee solo el primer cuadro de un GIF animado.
    const png = await sharp(source)
      .resize({ width: IMAGE_WIDTH_PX, withoutEnlargement: true })
      .png()
      .toBuffer();

    remember(url, png);
    return png;
  } catch {
    return null;
  }
}
