/**
 * Textos de ejercicios en español.
 *
 * ExerciseDB solo devuelve inglés, así que la traducción vive acá:
 * - Músculos, partes del cuerpo y equipamiento: diccionario general (cualquier ejercicio del
 *   catálogo). Lo que no esté en el diccionario se muestra tal cual vino de la API.
 * - Nombre y pasos: traducción escrita a mano para los ejercicios conocidos (por ID de
 *   ExerciseDB). El resto se muestra en inglés hasta que se agregue acá.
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

interface CuratedExercise {
  name: string;
  /** Pasos sin el prefijo "Step:N" (la pantalla los numera). */
  steps: string[];
}

/** Traducciones escritas a mano, por ID de ExerciseDB. */
const EXERCISES: Record<string, CuratedExercise> = {
  EIeI8Vf: {
    name: 'Press de banca con barra',
    steps: [
      'Acostate en un banco con los pies firmes en el piso y la espalda apoyada contra el banco.',
      'Tomá la barra con agarre prono, un poco más ancho que los hombros.',
      'Activá el torso y alineá las muñecas con los antebrazos.',
      'Empujá el peso hacia arriba manteniendo el tronco firme.',
      'Mantené las muñecas apiladas y usá una trayectoria de hombros que te resulte natural.',
      'Bajá el peso de forma controlada hasta la altura inicial antes de volver a empujar.',
    ],
  },
  LEprlgG: {
    name: 'Jalón al pecho en polea (rango completo)',
    steps: [
      'Sentate en la máquina de jalón con las rodillas bajo las almohadillas.',
      'Tomá la barra de la polea con agarre prono, un poco más ancho que los hombros.',
      'Sentate erguido y ubicá los hombros antes de bajar el agarre.',
      'Tirá del agarre hacia abajo llevando los codos hacia las costillas; mantené el torso estable.',
      'Tirá con los codos en lugar de inclinarte mucho hacia atrás para mover el agarre.',
      'Dejá subir el agarre de forma pareja hasta que los brazos queden estirados y volvé a ubicar los hombros.',
    ],
  },
  qXTaZnJ: {
    name: 'Sentadilla completa con barra',
    steps: [
      'Parate con los pies al ancho de los hombros y las puntas levemente hacia afuera.',
      'Apoyá la barra sobre la parte alta de la espalda y tomala con firmeza.',
      'Activá el abdomen y repartí la presión en todo el pie.',
      'Flexioná caderas y rodillas para bajar, manteniendo los pies apoyados y las rodillas alineadas con las puntas.',
      'Subí empujando con el pecho y las caderas a la vez; evitá que las rodillas se cierren hacia adentro.',
      'Extendete por completo, acomodá los pies y la respiración, y empezá la siguiente bajada.',
    ],
  },
  wQ2c4XD: {
    name: 'Peso muerto rumano con barra',
    steps: [
      'Parate con los pies al ancho de los hombros y las puntas hacia adelante.',
      'Tomá la barra con agarre prono, con las manos un poco más ancho que los hombros.',
      'Destrabá las rodillas y activá el abdomen antes de llevar la cadera hacia atrás.',
      'Llevá la cadera hacia atrás con una leve flexión de rodillas, bajando la carga pegada a las piernas hasta sentir el estiramiento de los isquiotibiales.',
      'Mantené el peso cerca de las piernas y frená cuando la espalda empiece a redondearse.',
      'Empujá la cadera hacia adelante para quedar erguido, sin inclinarte hacia atrás al final.',
    ],
  },
  znQUdHY: {
    name: 'Press de hombros sentado con mancuernas',
    steps: [
      'Sentate en un banco con una mancuerna en cada mano, apoyadas sobre los muslos.',
      'Antes de moverte, subí las mancuernas a la altura de los hombros con las palmas hacia adelante.',
      'Activá el torso y alineá las muñecas con los antebrazos.',
      'Empujá el peso hacia arriba manteniendo el tronco firme.',
      'Mantené las muñecas apiladas y usá una trayectoria de hombros que te resulte natural.',
      'Bajá el peso de forma controlada hasta la altura inicial antes de volver a empujar.',
    ],
  },
  slDvUAU: {
    name: 'Curl martillo con mancuernas',
    steps: [
      'Parate erguido con una mancuerna en cada mano y las palmas hacia el torso.',
      'Mantené los codos cerca del torso y rotá las palmas hasta que miren hacia adelante.',
      'Ubicá los hombros y la parte alta de los brazos antes de flexionar los codos.',
      'Hacé el curl con las palmas enfrentadas y los codos pegados a los costados; evitá balancearte hacia atrás.',
      'Mantené las palmas enfrentadas y las muñecas rectas.',
      'Bajá hasta que los codos queden casi estirados, manteniendo quietos los brazos.',
    ],
  },
  '3ZflifB': {
    name: 'Extensión de tríceps en polea',
    steps: [
      'Colocá una barra recta en una máquina de polea alta.',
      'Ponete de frente a la máquina con los pies al ancho de los hombros y una leve flexión de rodillas.',
      'Ubicate a una distancia del peso que mantenga el cable tenso.',
      'Mantené los codos cerca de las costillas y estirá los brazos contra el cable.',
      'Mantené los codos pegados al cuerpo en lugar de dejar que los hombros se balanceen.',
      'Volvé de forma controlada a la posición inicial antes de repetir.',
    ],
  },
  VBAWRPG: {
    name: 'Plancha frontal con peso',
    steps: [
      'Empezá acostado boca abajo en el piso.',
      'Apoyá los antebrazos en el suelo, con los codos justo debajo de los hombros.',
      'Activá el abdomen y buscá una posición que puedas sostener sin aguantar la respiración.',
      'Activá la zona media y sostené la posición respirando con normalidad.',
      'Seguí respirando con calma mientras mantenés la misma línea del cuerpo.',
      'Mantené la postura el tiempo planificado y salí de ella de forma controlada.',
    ],
  },
};

export interface ExerciseText {
  externalId?: string;
  name: string;
}

/** Nombre en español si está traducido; si no, el original. */
export function exerciseName(exercise: ExerciseText): string {
  return (exercise.externalId && EXERCISES[exercise.externalId]?.name) || exercise.name;
}

/** Nombre original en inglés, solo cuando se muestra traducido; si no, `null`. */
export function originalName(exercise: ExerciseText): string | null {
  return exerciseName(exercise) === exercise.name ? null : capitalize(exercise.name);
}

/** `true` si el nombre y los pasos de este ejercicio están traducidos. */
export const hasSpanishText = (externalId: string): boolean => externalId in EXERCISES;

/**
 * Pasos en español si el ejercicio está traducido; si no, los originales sin el prefijo "Step:N"
 * que ExerciseDB agrega (la pantalla ya numera cada paso).
 */
export function exerciseSteps(exercise: { externalId?: string; instructions: string[] }): string[] {
  const curated = exercise.externalId ? EXERCISES[exercise.externalId] : undefined;
  if (curated) return curated.steps;
  return exercise.instructions.map(stripStepPrefix);
}

export function stripStepPrefix(step: string): string {
  return step.replace(/^\s*step\s*:?\s*\d+\s*[:.)-]?\s*/i, '').trim();
}
