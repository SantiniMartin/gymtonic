/**
 * Textos de ejercicios en español.
 *
 * ExerciseDB solo devuelve inglés:
 * - Nombre y pasos: los traduce la API.
 * - Músculos, partes del cuerpo y equipamiento: los traduce este diccionario, porque la API usa
 *   los valores en inglés para filtrar. Lo que no esté se muestra tal cual vino.
 */

const MUSCLES: Record<string, string> = {
  abdominals: 'abdominales',
  abs: 'abdominales',
  abductors: 'abductores',
  adductors: 'aductores',
  'ankle stabilizers': 'estabilizadores del tobillo',
  ankles: 'tobillos',
  back: 'espalda',
  biceps: 'bíceps',
  brachialis: 'braquial',
  calves: 'pantorrillas',
  'cardiovascular system': 'sistema cardiovascular',
  chest: 'pecho',
  core: 'core',
  deltoids: 'deltoides',
  delts: 'deltoides',
  'erector spinae': 'erectores de la columna',
  feet: 'pies',
  forearms: 'antebrazos',
  glutes: 'glúteos',
  'grip muscles': 'músculos de agarre',
  groin: 'ingle',
  hamstrings: 'isquiotibiales',
  hands: 'manos',
  'hip flexors': 'flexores de cadera',
  infraspinatus: 'infraespinoso',
  'inner thighs': 'muslo interno',
  lats: 'dorsales',
  'latissimus dorsi': 'dorsal ancho',
  'levator scapulae': 'elevador de la escápula',
  'lower back': 'zona lumbar',
  obliques: 'oblicuos',
  pectorals: 'pectorales',
  quads: 'cuádriceps',
  quadriceps: 'cuádriceps',
  'rear deltoids': 'deltoides posteriores',
  rhomboids: 'romboides',
  'rotator cuff': 'manguito rotador',
  'serratus anterior': 'serrato anterior',
  shoulders: 'hombros',
  soleus: 'sóleo',
  spine: 'columna',
  sternocleidomastoid: 'esternocleidomastoideo',
  traps: 'trapecios',
  'tibialis anterior': 'tibial anterior',
  trapezius: 'trapecio',
  triceps: 'tríceps',
  'upper back': 'espalda alta',
  'upper chest': 'pecho superior',
  'wrist extensors': 'extensores de la muñeca',
  'wrist flexors': 'flexores de la muñeca',
  wrists: 'muñecas',
};

const BODY_PARTS: Record<string, string> = {
  back: 'espalda',
  cardio: 'cardio',
  chest: 'pecho',
  'lower arms': 'antebrazos',
  'lower legs': 'piernas (parte inferior)',
  neck: 'cuello',
  shoulders: 'hombros',
  'upper arms': 'brazos',
  'upper legs': 'muslos',
  waist: 'abdomen',
};

const EQUIPMENTS: Record<string, string> = {
  'ab wheel': 'rueda abdominal',
  assisted: 'asistido',
  band: 'banda elástica',
  barbell: 'barra',
  bodyweight: 'peso corporal',
  'body weight': 'peso corporal',
  'bosu ball': 'bosu',
  cable: 'polea',
  dumbbell: 'mancuernas',
  'elliptical machine': 'elíptico',
  'ez bar': 'barra Z',
  'ez barbell': 'barra Z',
  hammer: 'hammer',
  kettlebell: 'pesa rusa',
  'leverage machine': 'máquina de palanca',
  machine: 'máquina',
  'medicine ball': 'balón medicinal',
  'olympic barbell': 'barra olímpica',
  'resistance band': 'banda de resistencia',
  roller: 'rodillo',
  rope: 'soga',
  'skierg machine': 'skierg',
  'ski ergometer': 'ergómetro de esquí',
  'sled machine': 'trineo',
  'smith machine': 'máquina Smith',
  'stability ball': 'pelota de estabilidad',
  'stationary bike': 'bicicleta fija',
  'stepmill machine': 'escaladora',
  'suspension trainer': 'entrenador en suspensión',
  'tennis ball': 'pelota de tenis',
  tire: 'neumático',
  towel: 'toalla',
  'trap bar': 'barra hexagonal',
  'upper body ergometer': 'ergómetro de brazos',
  weighted: 'con peso',
  'wheel roller': 'rueda abdominal',
};

const capitalize = (s: string): string => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

function translate(dict: Record<string, string>, value: string): string {
  const key = value.trim().toLowerCase();
  return capitalize(dict[key] ?? key);
}

export const muscleLabel = (muscle: string): string => translate(MUSCLES, muscle);
export const bodyPartLabel = (part: string): string => translate(BODY_PARTS, part);
export const equipmentLabel = (equipment: string): string => translate(EQUIPMENTS, equipment);

export interface ExerciseText {
  name: string;
  /** Nombre en inglés; la API lo manda solo cuando `name` está traducido. */
  originalName?: string | null;
}

/** Nombre del ejercicio: la API ya lo devuelve en español. */
export const exerciseName = (exercise: ExerciseText): string => exercise.name;

/** Nombre original en inglés, o `null` si no hay traducción. */
export function originalName(exercise: ExerciseText): string | null {
  return exercise.originalName ? capitalize(exercise.originalName) : null;
}

/** Pasos sin el prefijo "Step:N" (una respuesta guardada sin conexión puede traerlo). */
export function exerciseSteps(exercise: { instructions: string[] }): string[] {
  return exercise.instructions.map(stripStepPrefix);
}

export function stripStepPrefix(step: string): string {
  return step.replace(/^\s*step\s*:?\s*\d+\s*[:.)-]?\s*/i, '').trim();
}
