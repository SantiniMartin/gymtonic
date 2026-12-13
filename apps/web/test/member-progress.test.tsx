import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MemberProgressPage from '@/app/member/progress/page';
import { api, type ApiOptions } from '@/lib/api';
import { bmiLabel, formErrors, summarize, type Measurement } from '@/lib/progress';

vi.mock('@/lib/api', () => ({
  api: vi.fn(),
  describeApiError: (_: unknown, fallback: string) => fallback,
  ApiError: class extends Error {},
}));
// jsdom no tiene tamaño: se reemplaza el gráfico y se deja ver qué datos recibe.
vi.mock('recharts', () => {
  const Nothing = () => null;
  return {
    ResponsiveContainer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    AreaChart: ({ data }: { data: { value: number }[] }) => (
      <output data-testid="chart">{data.map((d) => d.value).join(',')}</output>
    ),
    Area: Nothing,
    CartesianGrid: Nothing,
    Tooltip: Nothing,
    XAxis: Nothing,
    YAxis: Nothing,
  };
});

const mockApi = vi.mocked(api);

const entry = (id: string, date: string, weightKg: number, bmi: number): Measurement => ({
  id,
  date,
  weightKg,
  heightCm: 178,
  bmi,
  age: 26,
  notes: null,
});

let entries: Measurement[] = [];
const sent = (method: string) =>
  mockApi.mock.calls.filter(([, o]) => (o as ApiOptions | undefined)?.method === method);

beforeEach(() => {
  entries = [entry('b', '2025-12-05', 78.4, 24.7), entry('a', '2025-07-01', 82, 25.9)];
  mockApi.mockReset();
  mockApi.mockImplementation((path: string, options?: ApiOptions) => {
    if (options?.method === 'DELETE') {
      entries = entries.filter((e) => !path.endsWith(`/${e.id}`));
      return Promise.resolve(null as never);
    }
    if (options?.method) return Promise.resolve({} as never);
    return Promise.resolve(entries as never);
  });
});

afterEach(cleanup);

const chart = () => screen.getByTestId('chart').textContent;
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('reglas de progreso', () => {
  it('resume, clasifica el IMC y valida rangos', () => {
    const summary = summarize(entries);
    expect(summary.weight).toBe(78.4);
    expect(summary.weightChange).toBeCloseTo(-3.6);
    expect(summarize([]).weight).toBeNull();
    expect([bmiLabel(18), bmiLabel(24.9), bmiLabel(27), bmiLabel(31)]).toEqual([
      'Bajo peso',
      'Rango saludable',
      'Sobrepeso',
      'Obesidad',
    ]);
    const form = { date: '2030-01-01', weight: '10', height: '', notes: '' };
    expect(formErrors(form, '2026-12-13')).toEqual([
      'La fecha no puede ser futura.',
      'El peso debe estar entre 20 y 300 kg.',
    ]);
  });
});

describe('MemberProgressPage', () => {
  it('muestra indicadores, la curva en orden y alterna a IMC', async () => {
    render(<MemberProgressPage />);

    expect(await screen.findByText('78,4 kg', { selector: 'dd' })).toBeTruthy();
    expect(screen.getByText('−3,6 kg desde julio')).toBeTruthy();
    expect(screen.getByText('Rango saludable')).toBeTruthy();
    expect(chart()).toBe('82,78.4');

    fireEvent.click(screen.getByRole('tab', { name: 'IMC' }));
    expect(chart()).toBe('25.9,24.7');
  });

  it('no envía un control fuera de rango y guarda con coma decimal', async () => {
    render(<MemberProgressPage />);
    await screen.findByTestId('chart');
    fill('Peso corporal (kg)', '500');
    fireEvent.click(screen.getByRole('button', { name: '+ Guardar registro' }));
    expect(screen.getByText(/entre 20 y 300 kg/)).toBeTruthy();
    expect(sent('POST')).toHaveLength(0);

    fill('Peso corporal (kg)', '78,2');
    fill('Fecha del control', '2025-12-10');
    fireEvent.click(screen.getByRole('button', { name: '+ Guardar registro' }));

    await screen.findByText('Control guardado.');
    expect(sent('POST')[0]![1]).toMatchObject({
      json: { date: '2025-12-10', weightKg: 78.2, heightCm: 178, notes: null },
    });
  });

  it('edita un control con PUT', async () => {
    render(<MemberProgressPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar control del 01/07/2025' }));
    fill('Peso corporal (kg)', '81');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await screen.findByText('Control actualizado.');
    expect(sent('PUT')[0]![0]).toBe('/me/progress/a');
  });

  it('elimina con confirmación y actualiza la curva', async () => {
    render(<MemberProgressPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar control del 01/07/2025' }));
    expect(sent('DELETE')).toHaveLength(0);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar' }));

    await screen.findByText('Control eliminado.');
    await vi.waitFor(() => expect(chart()).toBe('78.4'));
  });

  it('invita a cargar el primer control', async () => {
    entries = [];
    render(<MemberProgressPage />);

    expect(await screen.findByText('Todavía no cargaste mediciones')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
