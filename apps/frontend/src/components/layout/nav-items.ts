import type { PermissionScope } from '@sigoa/shared';
import type { LucideIcon } from 'lucide-react';
import {
  BadgeCheck,
  BarChart3,
  BookMarked,
  BookOpen,
  Building2,
  CalendarClock,
  CalendarRange,
  ClipboardCheck,
  ClipboardList,
  DatabaseBackup,
  FileCheck,
  FileDown,
  FileText,
  GraduationCap,
  LayoutDashboard,
  ListChecks,
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  UsersRound,
  Workflow,
} from 'lucide-react';

export interface NavItem {
  readonly title: string;
  readonly href: string;
  readonly icon?: LucideIcon;
  readonly permission?: string;
  readonly scope?: PermissionScope;
  readonly activeMatch?: readonly string[];
}

export interface NavGroup {
  readonly id: string;
  readonly title: string;
  readonly icon: LucideIcon;
  readonly items: readonly NavItem[];
}

export const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: 'inicio',
    title: 'Inicio',
    icon: LayoutDashboard,
    items: [
      {
        title: 'Panel',
        href: '/',
        icon: LayoutDashboard,
      },
    ],
  },
  {
    id: 'administracion',
    title: 'Administración',
    icon: ShieldCheck,
    items: [
      {
        title: 'Usuarios',
        href: '/usuarios',
        icon: Users,
        permission: 'usuario.ver',
      },
      {
        title: 'Roles',
        href: '/roles',
        icon: ShieldCheck,
        permission: 'rol.ver',
      },
      {
        title: 'Backups',
        href: '/backups',
        icon: DatabaseBackup,
        permission: 'backup.descargar',
        scope: 'GLOBAL',
      },
    ],
  },
  {
    id: 'configuracion',
    title: 'Configuración',
    icon: SlidersHorizontal,
    items: [
      {
        title: 'Programa',
        href: '/configuracion/programa',
        icon: Building2,
        permission: 'parametro.ver',
      },
      {
        title: 'Semestres',
        href: '/configuracion/semestres',
        icon: CalendarRange,
        permission: 'parametro.ver',
      },
      {
        title: 'Parámetros',
        href: '/configuracion/parametros',
        icon: SlidersHorizontal,
        permission: 'parametro.ver',
      },
      {
        title: 'Escalas',
        href: '/configuracion/escalas',
        icon: ListChecks,
        permission: 'parametro.ver',
      },
    ],
  },
  {
    id: 'catalogo-documentos',
    title: 'Catálogo y documentos',
    icon: BookMarked,
    items: [
      {
        title: 'Catálogo',
        href: '/catalogo/versiones',
        icon: BookMarked,
        permission: 'catalogo.ver',
      },
      {
        title: 'Resoluciones',
        href: '/resoluciones',
        icon: FileCheck,
        permission: 'resolucion.ver',
      },
      {
        title: 'Plantillas',
        href: '/plantillas',
        icon: FileText,
        permission: 'plantilla.ver',
      },
      {
        title: 'Anexos',
        href: '/anexos',
        icon: FileDown,
        permission: 'documento.descargar',
      },
    ],
  },
  {
    id: 'grupos-interes',
    title: 'Grupos de interés',
    icon: UsersRound,
    items: [
      {
        title: 'Constituyentes',
        href: '/constituyentes',
        icon: UsersRound,
        permission: 'constituyente.ver',
      },
      {
        title: 'Listas Anexo 3',
        href: '/listas-constituyentes',
        icon: ClipboardList,
        permission: 'constituyente.ver',
      },
    ],
  },
  {
    id: 'gestion-calidad',
    title: 'Gestión de calidad',
    icon: Workflow,
    items: [
      {
        title: 'Dashboard',
        href: '/dashboard',
        icon: BarChart3,
        permission: 'reporte.ver',
        scope: 'OWN',
      },
      {
        title: 'Auditoría',
        href: '/auditoria',
        icon: ScrollText,
        permission: 'auditoria.ver',
        scope: 'GLOBAL',
      },
      {
        title: 'Comité de Calidad',
        href: '/comite-calidad',
        icon: BadgeCheck,
        permission: 'comite.ver',
      },
      {
        title: 'Ejecuciones',
        href: '/ejecuciones',
        icon: Workflow,
        permission: 'ejecucion.ver',
        activeMatch: ['/cronograma'],
      },
      {
        title: 'Sesiones',
        href: '/sesiones',
        icon: CalendarClock,
        permission: 'sesion.ver',
      },
      {
        title: 'Plan de mejora',
        href: '/planes-mejora',
        icon: ClipboardCheck,
        permission: 'plan_mejora.ver',
      },
    ],
  },
  {
    id: 'academico',
    title: 'Académico',
    icon: GraduationCap,
    items: [
      {
        title: 'Planes de estudio',
        href: '/planes-estudio',
        icon: GraduationCap,
        permission: 'academico.ver',
      },
      {
        title: 'Cursos del semestre',
        href: '/cursos-semestre',
        icon: CalendarRange,
        permission: 'academico.ver',
      },
      {
        title: 'Mis cursos',
        href: '/mis-cursos',
        icon: BookOpen,
        permission: 'academico.ver',
        scope: 'OWN',
      },
      {
        title: 'Instrumentos por aprobar',
        href: '/instrumentos-por-aprobar',
        icon: ClipboardCheck,
        permission: 'instrumento.aprobar',
        scope: 'GLOBAL',
      },
      {
        title: 'Mediciones por revisar',
        href: '/mediciones-por-revisar',
        icon: ListChecks,
        permission: 'medicion.revisar',
        scope: 'GLOBAL',
      },
      {
        title: 'Resultados por AG',
        href: '/resultados',
        icon: BarChart3,
        permission: 'resultado.ver',
        scope: 'GLOBAL',
      },
    ],
  },
] as const;
