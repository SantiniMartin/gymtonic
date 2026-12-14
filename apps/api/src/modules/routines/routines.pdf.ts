import type { Writable } from 'node:stream';
import PDFDocument from 'pdfkit';
import { translateMuscle, translateName } from '../exercises/i18n/translate.js';
import { getExercisePng } from './exercise-image.js';
import type { RoutineForPdf } from './routines.repository.js';

const MARGIN = 50;
const IMAGE_BOX = 90;
const BLOCK_HEIGHT = IMAGE_BOX + 10;
const WEEK_DAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

function formatDate(date: Date): string {
  const [year, month, day] = date.toISOString().slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
}

function fullName(user: { firstName: string; lastName: string }): string {
  return `${user.firstName} ${user.lastName}`;
}

function slug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Nombre de archivo legible, por ejemplo "rutina-fuerza-perez.pdf". */
export function routinePdfFileName(routine: RoutineForPdf): string {
  const parts = ['rutina', slug(routine.name), slug(routine.member.user.lastName)].filter(Boolean);
  return `${parts.join('-')}.pdf`;
}

function ensureSpace(doc: PDFKit.PDFDocument, height: number): void {
  if (doc.y + height > doc.page.height - doc.page.margins.bottom) doc.addPage();
}

/** Descarga (con caché) las imágenes de todos los ejercicios de la rutina. */
async function loadImages(routine: RoutineForPdf): Promise<Map<string, Buffer>> {
  const urls = new Set<string>();
  for (const day of routine.days) {
    for (const item of day.exercises) {
      if (item.exercise.gifUrl) urls.add(item.exercise.gifUrl);
    }
  }

  const images = new Map<string, Buffer>();
  await Promise.all(
    [...urls].map(async (url) => {
      const png = await getExercisePng(url);
      if (png) images.set(url, png);
    }),
  );
  return images;
}

/** Genera el PDF de la rutina y lo escribe en `out` (por ejemplo, la respuesta HTTP). */
export async function writeRoutinePdf(routine: RoutineForPdf, out: Writable): Promise<void> {
  // Las imágenes se bajan antes de escribir: así un fallo no deja un PDF a medias.
  const images = await loadImages(routine);

  const doc = new PDFDocument({
    size: 'A4',
    margin: MARGIN,
    info: { Title: routine.name },
  });
  doc.pipe(out);

  // ── Encabezado ──
  doc.font('Helvetica-Bold').fontSize(20).text(routine.name);
  doc.moveDown(0.3);

  doc.font('Helvetica').fontSize(11).fillColor('#444444');
  doc.text(`Alumno: ${fullName(routine.member.user)}`);
  doc.text(`Entrenador: ${fullName(routine.trainer.user)}`);
  doc.text(
    `Desde: ${formatDate(routine.startDate)}` +
      (routine.endDate ? `    Hasta: ${formatDate(routine.endDate)}` : ''),
  );
  if (routine.description) {
    doc.moveDown(0.3);
    doc.text(routine.description);
  }
  doc.fillColor('#000000');
  doc.moveDown();

  // ── Días y ejercicios ──
  for (const day of routine.days) {
    ensureSpace(doc, 30 + BLOCK_HEIGHT);

    const weekDay = day.dayOfWeek !== null ? ` (${WEEK_DAYS[day.dayOfWeek] ?? ''})` : '';
    doc.font('Helvetica-Bold').fontSize(14).text(`Día ${day.order}: ${day.title}${weekDay}`);
    doc.moveDown(0.4);

    for (const item of day.exercises) {
      ensureSpace(doc, BLOCK_HEIGHT);

      const top = doc.y;
      const textX = MARGIN + IMAGE_BOX + 12;
      const textWidth = doc.page.width - MARGIN - textX;

      const png = item.exercise.gifUrl ? images.get(item.exercise.gifUrl) : undefined;
      if (png) doc.image(png, MARGIN, top, { fit: [IMAGE_BOX, IMAGE_BOX] });

      doc
        .font('Helvetica-Bold')
        .fontSize(12)
        .text(
          `${item.order}. ${translateName(item.exercise.externalId, item.exercise.name)}`,
          textX,
          top,
          { width: textWidth },
        );

      const details = [`${item.sets} x ${item.reps}`];
      if (item.restSec) details.push(`descanso ${item.restSec} s`);
      const weight = item.weightKg?.toNumber();
      if (weight) details.push(`${weight} kg`);
      doc.font('Helvetica').fontSize(11).text(details.join('   |   '), textX, doc.y, {
        width: textWidth,
      });

      doc.fontSize(10).fillColor('#555555');
      if (item.exercise.targetMuscles.length > 0) {
        const muscles = item.exercise.targetMuscles.map(translateMuscle).join(', ');
        doc.text(`Músculo: ${muscles}`, textX, doc.y, { width: textWidth });
      }
      if (item.notes) {
        doc.text(`Notas: ${item.notes}`, textX, doc.y, { width: textWidth });
      }
      doc.fillColor('#000000');

      doc.x = MARGIN;
      doc.y = Math.max(doc.y, top + BLOCK_HEIGHT) + 6;
    }

    doc.moveDown(0.5);
  }

  doc.end();
}
