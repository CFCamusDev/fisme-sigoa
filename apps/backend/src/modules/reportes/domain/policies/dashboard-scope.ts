export type DashboardScope = 'GLOBAL' | 'OWN';

/** Secciones del dashboard que solo ve quien tiene alcance Global (LS-7, LS-9). */
export function showsProgramSections(scope: DashboardScope): boolean {
  return scope === 'GLOBAL';
}

/** «Mis cursos» solo se informa con alcance Propio (el docente ve lo suyo). */
export function showsOwnCourses(scope: DashboardScope): boolean {
  return scope === 'OWN';
}
