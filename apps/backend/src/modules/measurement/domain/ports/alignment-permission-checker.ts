export type AlignmentPermission = 'matriz.ver' | 'matriz.editar';

export interface AlignmentPermissionChecker {
  assertAllowed(params: {
    actorId: string;
    permission: AlignmentPermission;
    scope: 'GLOBAL';
  }): Promise<void>;
}
