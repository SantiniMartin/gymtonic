/**
 * Variables de entorno de la API.
 * Se leen una sola vez al arrancar; si falta una obligatoria, el proceso termina con un mensaje claro.
 */

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`❌ Falta la variable de entorno ${name} (revisá apps/api/.env)`);
    process.exit(1);
  }
  return value;
}

function optional(name: string, defaultValue: string): string {
  return process.env[name] || defaultValue;
}

const MIN_SECRET_LENGTH = 32;

/** Secreto obligatorio con largo mínimo (para firmar tokens). */
function secret(name: string): string {
  const value = required(name);
  if (value.length < MIN_SECRET_LENGTH) {
    console.error(`❌ ${name} debe tener al menos ${MIN_SECRET_LENGTH} caracteres`);
    process.exit(1);
  }
  return value;
}

const IS_PRODUCTION = process.env.NODE_ENV === 'production';

export const env = {
  NODE_ENV: optional('NODE_ENV', 'development'),
  PORT: Number(optional('PORT', '4000')),
  LOG_LEVEL: optional('LOG_LEVEL', 'info'),
  CORS_ORIGINS: optional('CORS_ORIGINS', 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim()),

  DATABASE_URL: required('DATABASE_URL'),
  REDIS_URL: optional('REDIS_URL', 'redis://localhost:6379'),

  JWT_ACCESS_SECRET: secret('JWT_ACCESS_SECRET'),
  JWT_REFRESH_SECRET: secret('JWT_REFRESH_SECRET'),

  SMTP_HOST: optional('SMTP_HOST', 'localhost'),
  SMTP_PORT: Number(optional('SMTP_PORT', '1025')),
  SMTP_FROM: optional('SMTP_FROM', 'Gym Tonic <no-reply@gymtonic.local>'),
  WEB_BASE_URL: optional('WEB_BASE_URL', 'http://localhost:5173'),
  EXERCISEDB_BASE_URL: optional('EXERCISEDB_BASE_URL', 'https://oss.exercisedb.dev/api/v1'),
  /** Importar el catálogo al arrancar si falta. Activo por defecto solo en producción. */
  EXERCISES_SYNC_ON_START:
    optional('EXERCISES_SYNC_ON_START', String(process.env.NODE_ENV === 'production')) === 'true',

  BILLING_JOB_ENABLED: optional('BILLING_JOB_ENABLED', 'true') !== 'false',
  BILLING_JOB_HOUR_UTC: Number(optional('BILLING_JOB_HOUR_UTC', '3')),
  MP_WEBHOOK_SECRET: optional('MP_WEBHOOK_SECRET', 'gymtonic-dev-webhook-secret-change-in-prod'),
  NOTICES_JOB_ENABLED: optional('NOTICES_JOB_ENABLED', 'true') !== 'false',
  NOTICES_JOB_HOUR: Number(optional('NOTICES_JOB_HOUR', '9')),
  GYM_TIMEZONE: optional('GYM_TIMEZONE', 'America/Argentina/Buenos_Aires'),

  VAPID_PUBLIC_KEY: optional('VAPID_PUBLIC_KEY', ''),
  VAPID_PRIVATE_KEY: optional('VAPID_PRIVATE_KEY', ''),
  VAPID_SUBJECT: optional('VAPID_SUBJECT', 'mailto:no-reply@gymtonic.local'),

  /** Documentación Swagger en /api/docs. Por defecto activa, salvo en producción. */
  DOCS_ENABLED: optional('DOCS_ENABLED', IS_PRODUCTION ? 'false' : 'true') !== 'false',
};
