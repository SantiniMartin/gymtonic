import { describe, expect, it } from 'vitest';
import { ageAt, bodyMassIndex } from '../../../src/lib/body-metrics.js';

const date = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe('ageAt', () => {
  const birth = date('1995-04-12');

  it('devuelve null si no hay fecha de nacimiento', () => {
    expect(ageAt(null, date('2026-11-20'))).toBeNull();
  });

  it('el día del cumpleaños ya cumplió los años', () => {
    expect(ageAt(birth, date('2026-04-12'))).toBe(31);
  });

  it('el día anterior al cumpleaños todavía no los cumplió', () => {
    expect(ageAt(birth, date('2026-04-11'))).toBe(30);
  });

  it('después del cumpleaños del año ya los cumplió', () => {
    expect(ageAt(birth, date('2026-11-20'))).toBe(31);
  });

  it('antes del mes del cumpleaños todavía no los cumplió', () => {
    expect(ageAt(date('1995-12-25'), date('2026-06-01'))).toBe(30);
  });

  it('el día del nacimiento tiene 0 años', () => {
    expect(ageAt(date('2026-01-01'), date('2026-01-01'))).toBe(0);
  });

  it('devuelve null si la fecha es anterior al nacimiento', () => {
    expect(ageAt(date('2026-01-01'), date('2025-12-31'))).toBeNull();
  });

  it('maneja a quien nació un 29 de febrero', () => {
    const leap = date('2000-02-29');

    expect(ageAt(leap, date('2026-02-28'))).toBe(25);
    expect(ageAt(leap, date('2026-03-01'))).toBe(26);
  });

  it('calcula la edad a la fecha dada, no a la de hoy', () => {
    expect(ageAt(birth, date('2020-06-01'))).toBe(25);
    expect(ageAt(birth, date('2010-06-01'))).toBe(15);
  });
});

describe('bodyMassIndex', () => {
  it('calcula peso / altura² y redondea a un decimal', () => {
    expect(bodyMassIndex(78.5, 176)).toBe(25.3);
    expect(bodyMassIndex(70, 175)).toBe(22.9);
    expect(bodyMassIndex(80, 180)).toBe(24.7);
  });

  it('devuelve null si falta el peso', () => {
    expect(bodyMassIndex(null, 175)).toBeNull();
  });

  it('devuelve null si falta la altura', () => {
    expect(bodyMassIndex(70, null)).toBeNull();
  });

  it('devuelve null si faltan los dos', () => {
    expect(bodyMassIndex(null, null)).toBeNull();
  });

  it('devuelve null si la altura es 0 o negativa', () => {
    expect(bodyMassIndex(70, 0)).toBeNull();
    expect(bodyMassIndex(70, -170)).toBeNull();
  });
});
