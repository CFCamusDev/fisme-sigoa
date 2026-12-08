export type MeasurementPermission = 'medicion.registrar' | 'medicion.ver';

export interface MeasurementPermissionChecker {
  assertAllowedOnResource(params: {
    actorId: string;
    permission: MeasurementPermission;
    resource: { type: 'COURSE_OFFERING'; id: string };
    meta?: { method?: string; route?: string };
  }): Promise<void>;
}
