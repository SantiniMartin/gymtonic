import type { LucideIcon } from 'lucide-react';
import {
  Banknote,
  BookOpen,
  CalendarDays,
  ChartLine,
  ClipboardList,
  CreditCard,
  Dumbbell,
  LayoutDashboard,
  QrCode,
  ScanLine,
  ShieldCheck,
  Timer,
  Users,
  Wallet,
} from 'lucide-react';
import type { Role } from './api';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Etiqueta corta para la barra inferior mobile; sin ella el ítem no aparece ahí. */
  mobileLabel?: string;
}

export interface RoleNavigation {
  /** Subtítulo bajo la marca (Figma: "PORTAL DEL SOCIO", "PANEL ENTRENADOR", "ADMINISTRACIÓN"). */
  portal: string;
  section: string;
  items: NavItem[];
}

/** Menú lateral de cada rol, tal como aparece en los frames 05, 10 y 14 de Figma. */
export const NAVIGATION: Record<Role, RoleNavigation> = {
  MEMBER: {
    portal: 'PORTAL DEL SOCIO',
    section: 'MI ENTRENAMIENTO',
    items: [
      { href: '/member', label: 'Inicio y mi QR', icon: QrCode, mobileLabel: 'Mi QR' },
      { href: '/member/routines', label: 'Mis rutinas', icon: Dumbbell, mobileLabel: 'Rutinas' },
      { href: '/member/exercises', label: 'Catálogo de ejercicios', icon: BookOpen },
      { href: '/member/progress', label: 'Mi progreso', icon: ChartLine, mobileLabel: 'Progreso' },
      {
        href: '/member/schedules',
        label: 'Horarios y entrenador',
        icon: CalendarDays,
        mobileLabel: 'Horarios',
      },
      {
        href: '/member/invoices',
        label: 'Mis cuotas y pagos',
        icon: CreditCard,
        mobileLabel: 'Cuotas',
      },
    ],
  },
  TRAINER: {
    portal: 'PANEL ENTRENADOR',
    section: 'GESTIÓN EN SALA',
    items: [
      { href: '/trainer', label: 'Mis alumnos', icon: Users },
      { href: '/trainer/routines', label: 'Constructor de rutinas', icon: ClipboardList },
      { href: '/trainer/exercises', label: 'Catálogo de ejercicios', icon: BookOpen },
      { href: '/trainer/shifts', label: 'Fichaje de turnos', icon: Timer },
      { href: '/trainer/salary', label: 'Mi salario y nóminas', icon: Wallet },
    ],
  },
  ADMIN: {
    portal: 'ADMINISTRACIÓN',
    section: 'OPERACIÓN DEL GIMNASIO',
    items: [
      { href: '/admin', label: 'Dashboard y KPIs', icon: LayoutDashboard },
      { href: '/admin/users', label: 'Usuarios y roles', icon: Users },
      { href: '/admin/payments', label: 'Pagos, cuotas y precios', icon: CreditCard },
      { href: '/admin/payroll', label: 'Nómina entrenadores', icon: Banknote },
      { href: '/admin/access', label: 'Recepción QR cámara', icon: ScanLine },
      { href: '/admin/audit', label: 'Auditoría del sistema', icon: ShieldCheck },
    ],
  },
};

/** La ruta raíz de cada rol solo se marca activa en coincidencia exacta; el resto, por prefijo. */
export function isNavItemActive(pathname: string, href: string, rootHref: string): boolean {
  if (href === rootHref) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function getInitials(firstName: string, lastName: string): string {
  return `${firstName.trim().charAt(0)}${lastName.trim().charAt(0)}`.toUpperCase();
}
