export type InstrumentPermission =
  | 'instrumento.ver'
  | 'instrumento.editar'
  | 'instrumento.enviar'
  | 'instrumento.observar'
  | 'instrumento.aprobar';

export interface InstrumentPermissionChecker {
  assertAllowed(params: {
    actorId: string;
    permission: InstrumentPermission;
    scope: 'GLOBAL' | 'OWN';
  }): Promise<void>;

  assertAllowedOnResource(params: {
    actorId: string;
    permission: InstrumentPermission;
    resource: { type: 'COURSE_OFFERING'; id: string };
    meta?: { method?: string; route?: string };
  }): Promise<void>;
}
