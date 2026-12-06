/**
 * Minutos entre el ingreso y el egreso de un turno, redondeados al minuto más cercano.
 * Lanza RangeError si alguna fecha es inválida o si el egreso es anterior al ingreso.
 */
export function shiftDurationMinutes(checkIn: Date, checkOut: Date): number {
  if (Number.isNaN(checkIn.getTime()) || Number.isNaN(checkOut.getTime())) {
    throw new RangeError('checkIn y checkOut deben ser fechas válidas');
  }
  const ms = checkOut.getTime() - checkIn.getTime();
  if (ms < 0) {
    throw new RangeError('checkOut no puede ser anterior a checkIn');
  }
  return Math.round(ms / 60_000);
}
