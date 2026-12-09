export type MeasurementPermission =
  | 'medicion.registrar'
  | 'medicion.ver'
  | 'medicion.enviar'
  | 'medicion.revisar'
  | 'medicion.devolver'
  | 'documento.descargar';

export interface MeasurementPermissionChecker {
  assertAllowedOnResource(params: {
    actorId: string;
    permission: MeasurementPermission;
    resource: { type: 'COURSE_OFFERING'; id: string };
    meta?: { method?: string; route?: string };
  }): Promise<void>;

  assertAllowed(params: {
    actorId: string;
    permission: MeasurementPermission;
    scope: 'GLOBAL' | 'OWN';
  }): Promise<void>;
}
