/**
 * ExerciseDB solo tiene inglés: la API traduce al responder. La caché guarda el original, así
 * que un ejercicio nuevo (o un paso que cambie) se muestra en inglés hasta que se traduzca.
 */
import { createHash } from 'node:crypto';
import { MUSCLES_ES } from './muscles.es.js';
import { NAMES_ES } from './names.es.js';
import { STEPS_ES } from './steps.es.js';

/** ExerciseDB antepone "Step:1" a cada paso; las pantallas ya los numeran. */
const stripStepPrefix = (step: string): string =>
  step.replace(/^\s*step\s*:?\s*\d+\s*[:.)-]?\s*/i, '').trim();

export function translateName(externalId: string, name: string): string {
  return NAMES_ES[externalId] ?? name;
}

export function translateStep(step: string): string {
  const text = stripStepPrefix(step);
  return STEPS_ES[createHash('sha1').update(text).digest('hex').slice(0, 12)] ?? text;
}

/** `instructions` es JSON en la base: se ignora lo que no sea texto. */
export function translateSteps(instructions: unknown): string[] {
  if (!Array.isArray(instructions)) return [];
  return instructions.filter((step): step is string => typeof step === 'string').map(translateStep);
}

export const translateMuscle = (muscle: string): string =>
  MUSCLES_ES[muscle.toLowerCase()] ?? muscle;
