import { formatDecimal } from '@/lib/home';

interface Point {
  date: string;
  value: number;
}

const WIDTH = 600;
const HEIGHT = 160;
const PAD = 14;

const shortDate = (key: string) => `${key.slice(8)}/${key.slice(5, 7)}/${key.slice(2, 4)}`;

/** Curva de peso: una sola serie, con el valor de cada control al pasar el mouse. */
export function WeightChart({ points }: { points: Point[] }) {
  if (points.length < 2) {
    return (
      <p className="rounded-[10px] border border-border bg-surface-inset p-4 text-sm text-text-muted">
        Hacen falta al menos dos controles de peso para dibujar la curva.
      </p>
    );
  }

  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const x = (i: number) => PAD + (i * (WIDTH - PAD * 2)) / (points.length - 1);
  const y = (v: number) =>
    max === min ? HEIGHT / 2 : PAD + ((max - v) * (HEIGHT - PAD * 2)) / (max - min);
  const first = points[0]!;
  const last = points.at(-1)!;

  return (
    <figure className="rounded-[10px] border border-border bg-surface-inset p-4">
      <figcaption className="mb-2 flex justify-between text-xs text-text-muted">
        <span>Peso (kg)</span>
        <span className="font-mono">
          mín {formatDecimal(min)} · máx {formatDecimal(max)}
        </span>
      </figcaption>
      {/* La línea se estira al ancho disponible; los puntos van aparte para no deformarse. */}
      <div className="relative h-44 text-accent-text">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`Evolución del peso: de ${formatDecimal(first.value)} kg a ${formatDecimal(last.value)} kg`}
          className="absolute inset-0 size-full"
        >
          <polyline
            points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {points.map((p, i) => (
          <span
            key={`${p.date}-${i}`}
            title={`${shortDate(p.date)}: ${formatDecimal(p.value)} kg`}
            className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current"
            style={{ left: `${(x(i) / WIDTH) * 100}%`, top: `${(y(p.value) / HEIGHT) * 100}%` }}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between font-mono text-[11px] text-text-muted">
        <span>{shortDate(first.date)}</span>
        <span>{shortDate(last.date)}</span>
      </div>
    </figure>
  );
}
