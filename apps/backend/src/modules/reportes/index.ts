import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';

export interface ReportesModuleDependencies {
  readonly dbProvider: DbProvider;
}

export interface ReportesModule {
  readonly name: 'reportes';
}

/**
 * Composición del módulo `reportes` (M13). Es un modelo de lectura: sus casos de uso no cambian
 * datos. Los casos de uso y las rutas se agregan con HU-069.
 */
export function createReportesModule(deps: ReportesModuleDependencies): ReportesModule {
  void deps;
  return { name: 'reportes' };
}
