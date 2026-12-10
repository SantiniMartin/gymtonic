import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { THEME_STORAGE_KEY, ThemeProvider } from '@/lib/theme-context';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Drawer,
  DumbbellLoader,
  Input,
  Modal,
  Pagination,
  Select,
  Tabs,
  ThemeToggle,
} from '@/components/ui';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.className = '';
});

describe('ThemeProvider + ThemeToggle', () => {
  it('inicia en modo oscuro por defecto y alterna a modo claro persistiendo en localStorage', () => {
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    const toggleBtn = screen.getByRole('button', { name: /cambiar a modo claro/i });
    fireEvent.click(toggleBtn);

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.classList.contains('light')).toBe(true);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('recupera el tema claro guardado en localStorage al montar', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light');

    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(screen.getByRole('button', { name: /cambiar a modo oscuro/i })).toBeTruthy();
  });
});

describe('Componentes UI · Sistema GYM TONIC', () => {
  it('renderiza Button con estado loading deshabilitado y Badge con punto', () => {
    render(
      <div>
        <Button loading>Guardando</Button>
        <Badge variant="warning" dot mono>
          WARNED
        </Badge>
      </div>,
    );

    const btn = screen.getByRole('button', { name: 'Guardando' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute('aria-busy')).toBe('true');
    expect(screen.getByText('WARNED')).toBeTruthy();
  });

  it('asocia label, statusHint y error accesible en Input y Select', () => {
    render(
      <div>
        <Input label="Correo electrónico" statusHint="Requerido" error="Formato inválido" />
        <Select
          label="Rol"
          options={[
            { value: 'MEMBER', label: 'Socio' },
            { value: 'TRAINER', label: 'Entrenador' },
          ]}
          defaultValue="MEMBER"
        />
      </div>,
    );

    const input = screen.getByLabelText('Correo electrónico');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toBe('Formato inválido');

    const select = screen.getByLabelText('Rol') as HTMLSelectElement;
    expect(select.value).toBe('MEMBER');
  });

  it('navega Tabs con clic y flechas de teclado, y cambia páginas en Pagination', () => {
    const onTabChange = vi.fn();
    const onPageChange = vi.fn();

    render(
      <Card>
        <CardHeader title="Prueba" subtitle="Subtítulo" />
        <CardContent>
          <Tabs
            items={[
              { id: 'dia1', label: 'Día 1 · Piernas', count: 5 },
              { id: 'dia2', label: 'Día 2 · Empuje', count: 6 },
            ]}
            value="dia1"
            onChange={onTabChange}
          />
          <Pagination
            page={2}
            totalPages={4}
            totalItems={40}
            pageSize={10}
            onPageChange={onPageChange}
          />
        </CardContent>
      </Card>,
    );

    const tablist = screen.getByRole('tablist');
    fireEvent.keyDown(tablist, { key: 'ArrowRight' });
    expect(onTabChange).toHaveBeenCalledWith('dia2');

    expect(screen.getByText('Mostrando 11–20 de 40')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it('abre y cierra Modal y Drawer con tecla Escape y renderiza DumbbellLoader', () => {
    const onCloseModal = vi.fn();
    const onCloseDrawer = vi.fn();

    render(
      <div>
        <DumbbellLoader label="Cargando…" />
        <Modal open onClose={onCloseModal} title="Mi cuenta">
          Contenido modal
        </Modal>
        <Drawer open onClose={onCloseDrawer} placement="bottom" title="Ejercicio #0586">
          Contenido drawer
        </Drawer>
      </div>,
    );

    expect(screen.getByRole('status').textContent).toContain('Cargando…');
    expect(screen.getByText('Contenido modal')).toBeTruthy();
    expect(screen.getByText('Contenido drawer')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCloseModal).toHaveBeenCalledTimes(1);
    expect(onCloseDrawer).toHaveBeenCalledTimes(1);
  });
});
