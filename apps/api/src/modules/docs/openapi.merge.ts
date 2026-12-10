type Json = Record<string, unknown>;

export interface OpenApiFragment {
  /** Nombre del archivo, solo para armar mensajes de error claros. */
  name: string;
  content: unknown;
}

/** Claves que debe definir un único archivo (base.yaml). */
const SINGLE_KEYS: readonly string[] = ['openapi', 'info', 'servers', 'security'];

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Copia las entradas de `source` en `target`; una clave repetida es un error. */
function addUnique(target: Json, source: unknown, where: string): void {
  if (!isObject(source)) throw new Error(`${where}: debe ser un objeto`);
  for (const [key, value] of Object.entries(source)) {
    if (key in target) throw new Error(`${where}: "${key}" está definido en más de un archivo`);
    target[key] = value;
  }
}

/**
 * Une los archivos de la documentación en un solo documento OpenAPI:
 * - `openapi`, `info`, `servers` y `security`: los define un solo archivo (base.yaml).
 * - `tags`: se concatenan.
 * - `paths` y cada sección de `components` (schemas, parameters, responses...): se combinan.
 *
 * Si una ruta, un esquema o un parámetro aparece en dos archivos, lanza un error.
 */
export function mergeOpenApiFragments(fragments: OpenApiFragment[]): Json {
  const doc: Json = {};
  const tags: unknown[] = [];
  const paths: Json = {};
  const components: Record<string, Json> = {};

  for (const { name, content } of fragments) {
    if (!isObject(content)) throw new Error(`${name}: el archivo debe contener un objeto YAML`);

    for (const [key, value] of Object.entries(content)) {
      if (key === 'tags') {
        if (!Array.isArray(value)) throw new Error(`${name}: tags debe ser una lista`);
        tags.push(...value);
      } else if (key === 'paths') {
        addUnique(paths, value, `${name}: paths`);
      } else if (key === 'components') {
        if (!isObject(value)) throw new Error(`${name}: components debe ser un objeto`);
        for (const [section, entries] of Object.entries(value)) {
          components[section] ??= {};
          addUnique(components[section], entries, `${name}: components.${section}`);
        }
      } else if (SINGLE_KEYS.includes(key)) {
        if (key in doc) throw new Error(`${name}: "${key}" ya está definido en otro archivo`);
        doc[key] = value;
      } else {
        throw new Error(`${name}: clave desconocida "${key}"`);
      }
    }
  }

  return { ...doc, tags, paths, components };
}
