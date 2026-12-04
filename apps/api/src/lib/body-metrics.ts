/**
 * Edad en años cumplidos a una fecha dada.
 * Las fechas de tipo Date de Prisma vienen a medianoche UTC, por eso se usan los métodos UTC.
 * Devuelve null si no hay fecha de nacimiento o si la fecha es anterior al nacimiento.
 */
export function ageAt(birthDate: Date | null, at: Date): number | null {
  if (!birthDate) return null;

  let age = at.getUTCFullYear() - birthDate.getUTCFullYear();
  const beforeBirthday =
    at.getUTCMonth() < birthDate.getUTCMonth() ||
    (at.getUTCMonth() === birthDate.getUTCMonth() && at.getUTCDate() < birthDate.getUTCDate());
  if (beforeBirthday) age -= 1;

  return age >= 0 ? age : null;
}

/**
 * Índice de masa corporal: peso (kg) / altura (m)², redondeado a un decimal.
 * Devuelve null si falta el peso o la altura.
 */
export function bodyMassIndex(weightKg: number | null, heightCm: number | null): number | null {
  if (weightKg === null || heightCm === null || heightCm <= 0) return null;

  const meters = heightCm / 100;
  return Math.round((weightKg / (meters * meters)) * 10) / 10;
}
