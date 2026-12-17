import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createTestEnv } from '../../../../test/test-env.js';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import {
  expectForbiddenWithoutPermission,
  type HttpMethod,
} from '../../../../test/http/expect-forbidden-without-permission.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const openApiPath = path.resolve(__dirname, '../../../../../openapi/openapi.json');

interface ProtectedEndpointSpec {
  readonly method: HttpMethod;
  readonly openApiPath: string;
  readonly requestPath: string;
  readonly requiredPermission: string;
  readonly sampleBody?: Record<string, unknown>;
}

/**
 * Operaciones con bearerAuth que solo exigen estar autenticado (actúan sobre la propia
 * sesión o los propios permisos del actor) y no requieren un código de permiso del catálogo (D11).
 */
const SELF_AUTHENTICATED_OPERATIONS = new Set<string>([
  'POST /auth/logout',
  'GET /me/permissions',
  'GET /me/onboarding-progress',
]);

const PROTECTED_ENDPOINTS: readonly ProtectedEndpointSpec[] = [
  {
    method: 'get',
    openApiPath: '/users',
    requestPath: '/users',
    requiredPermission: 'usuario.ver',
  },
  {
    method: 'post',
    openApiPath: '/users',
    requestPath: '/users',
    requiredPermission: 'usuario.crear',
    sampleBody: {
      names: 'Nuevo',
      firstSurname: 'Usuario',
      email: 'nuevo.usuario@untrm.edu.pe',
      roleIds: ['role-1'],
    },
  },
  {
    method: 'get',
    openApiPath: '/users/{id}',
    requestPath: '/users/usr_target_1',
    requiredPermission: 'usuario.ver',
  },
  {
    method: 'patch',
    openApiPath: '/users/{id}',
    requestPath: '/users/usr_target_1',
    requiredPermission: 'usuario.editar',
    sampleBody: {
      names: 'Nombre Editado',
    },
  },
  {
    method: 'patch',
    openApiPath: '/users/{id}/status',
    requestPath: '/users/usr_target_1/status',
    requiredPermission: 'usuario.editar',
    sampleBody: {
      status: 'INACTIVE',
    },
  },
  {
    method: 'put',
    openApiPath: '/users/{id}/roles',
    requestPath: '/users/usr_target_1/roles',
    requiredPermission: 'usuario.editar',
    sampleBody: {
      roleIds: ['role-1'],
    },
  },
  {
    method: 'put',
    openApiPath: '/users/{id}/permissions',
    requestPath: '/users/usr_target_1/permissions',
    requiredPermission: 'permiso.asignar',
    sampleBody: {
      permissions: [{ code: 'usuario.ver', scope: 'GLOBAL' }],
    },
  },
  {
    method: 'get',
    openApiPath: '/users/{id}/effective-permissions',
    requestPath: '/users/usr_target_1/effective-permissions',
    requiredPermission: 'usuario.ver',
  },
  {
    method: 'get',
    openApiPath: '/roles',
    requestPath: '/roles',
    requiredPermission: 'rol.ver',
  },
  {
    method: 'post',
    openApiPath: '/roles',
    requestPath: '/roles',
    requiredPermission: 'rol.editar',
    sampleBody: {
      name: 'Rol de Prueba',
    },
  },
  {
    method: 'patch',
    openApiPath: '/roles/{id}',
    requestPath: '/roles/role_target_1',
    requiredPermission: 'rol.editar',
    sampleBody: {
      name: 'Rol Renombrado',
    },
  },
  {
    method: 'patch',
    openApiPath: '/roles/{id}/status',
    requestPath: '/roles/role_target_1/status',
    requiredPermission: 'rol.editar',
    sampleBody: {
      status: 'INACTIVE',
    },
  },
  {
    method: 'put',
    openApiPath: '/roles/{id}/permissions',
    requestPath: '/roles/role_target_1/permissions',
    requiredPermission: 'rol.editar',
    sampleBody: {
      permissions: [{ code: 'rol.ver', scope: 'GLOBAL' }],
    },
  },
  {
    method: 'get',
    openApiPath: '/permissions',
    requestPath: '/permissions',
    requiredPermission: 'rol.ver',
  },
  {
    method: 'get',
    openApiPath: '/program',
    requestPath: '/program',
    requiredPermission: 'parametro.ver',
  },
  {
    method: 'patch',
    openApiPath: '/program',
    requestPath: '/program',
    requiredPermission: 'parametro.editar',
    sampleBody: {
      name: 'Ingeniería de Sistemas',
    },
  },
  {
    method: 'get',
    openApiPath: '/semesters',
    requestPath: '/semesters',
    requiredPermission: 'parametro.ver',
  },
  {
    method: 'post',
    openApiPath: '/semesters',
    requestPath: '/semesters',
    requiredPermission: 'parametro.editar',
    sampleBody: {
      code: '2027-I',
      startDate: '2027-03-01',
      endDate: '2027-07-31',
    },
  },
  {
    method: 'get',
    openApiPath: '/parameters',
    requestPath: '/parameters',
    requiredPermission: 'parametro.ver',
  },
  {
    method: 'post',
    openApiPath: '/parameters',
    requestPath: '/parameters',
    requiredPermission: 'parametro.editar',
    sampleBody: {
      semesterCode: '2027-I',
      values: [{ key: 'UMBRAL_LOGRADO', value: 15 }],
    },
  },
  {
    method: 'get',
    openApiPath: '/response-scales',
    requestPath: '/response-scales',
    requiredPermission: 'parametro.ver',
  },
  {
    method: 'post',
    openApiPath: '/response-scales',
    requestPath: '/response-scales',
    requiredPermission: 'parametro.editar',
    sampleBody: {
      code: 'EVIDENCE_4_V2',
      name: 'Evidencia 4 (v2)',
      type: 'EVIDENCE',
      levels: [
        { label: 'No se evidencia', value: 1, countsAsAchievement: false },
        { label: 'Se evidencia totalmente', value: 4, countsAsAchievement: true },
      ],
    },
  },
  {
    method: 'patch',
    openApiPath: '/response-scales/{id}',
    requestPath: '/response-scales/scale_target_1',
    requiredPermission: 'parametro.editar',
    sampleBody: { name: 'Nombre editado' },
  },
  {
    method: 'post',
    openApiPath: '/response-scales/{id}/duplicate',
    requestPath: '/response-scales/scale_target_1/duplicate',
    requiredPermission: 'parametro.editar',
    sampleBody: { code: 'COPIA_1', name: 'Copia' },
  },
  {
    method: 'get',
    openApiPath: '/catalog-versions',
    requestPath: '/catalog-versions',
    requiredPermission: 'catalogo.ver',
  },
  {
    method: 'post',
    openApiPath: '/catalog-versions',
    requestPath: '/catalog-versions',
    requiredPermission: 'catalogo.editar',
    sampleBody: {},
  },
  {
    method: 'get',
    openApiPath: '/catalog-versions/{id}',
    requestPath: '/catalog-versions/version_target_1',
    requiredPermission: 'catalogo.ver',
  },
  {
    method: 'get',
    openApiPath: '/catalog-versions/{baseId}/compare/{targetId}',
    requestPath: '/catalog-versions/version_base_1/compare/version_target_1',
    requiredPermission: 'catalogo.ver',
  },
  {
    method: 'put',
    openApiPath: '/catalog-versions/{id}/objectives',
    requestPath: '/catalog-versions/version_target_1/objectives',
    requiredPermission: 'catalogo.editar',
    sampleBody: { operation: 'REORDER', orderedIds: ['objective_1'] },
  },
  {
    method: 'put',
    openApiPath: '/catalog-versions/{id}/attributes',
    requestPath: '/catalog-versions/version_target_1/attributes',
    requiredPermission: 'catalogo.editar',
    sampleBody: { operation: 'REORDER', orderedIds: ['attribute_1'] },
  },
  {
    method: 'post',
    openApiPath: '/catalog-versions/{id}/validation',
    requestPath: '/catalog-versions/version_target_1/validation',
    requiredPermission: 'catalogo.editar',
    sampleBody: {},
  },
  {
    method: 'get',
    openApiPath: '/resolutions',
    requestPath: '/resolutions',
    requiredPermission: 'resolucion.ver',
  },
  {
    method: 'post',
    openApiPath: '/resolutions',
    requestPath: '/resolutions',
    requiredPermission: 'resolucion.registrar',
    sampleBody: {
      type: 'EDUCATIONAL_OBJECTIVE',
      number: 'RD-001/2027',
      issuedOn: '2026-11-10',
      catalogVersionId: 'version_target_1',
    },
  },
  {
    method: 'post',
    openApiPath: '/resolutions/{id}/approve',
    requestPath: '/resolutions/resolution_target_1/approve',
    requiredPermission: 'resolucion.aprobar',
  },
  {
    method: 'get',
    openApiPath: '/templates',
    requestPath: '/templates',
    requiredPermission: 'plantilla.ver',
  },
  {
    method: 'get',
    openApiPath: '/templates/{id}',
    requestPath: '/templates/template_target_1',
    requiredPermission: 'plantilla.ver',
  },
  {
    method: 'put',
    openApiPath: '/templates/{id}/draft',
    requestPath: '/templates/template_target_1/draft',
    requiredPermission: 'plantilla.editar',
    sampleBody: { content: '<p>Contenido de muestra</p>' },
  },
  {
    method: 'post',
    openApiPath: '/templates/{id}/publish',
    requestPath: '/templates/template_target_1/publish',
    requiredPermission: 'plantilla.publicar',
    sampleBody: { versionId: 'version_target_1', expectedUpdatedAt: '2026-11-05T10:00:00.000Z' },
  },
  {
    method: 'post',
    openApiPath: '/templates/{id}/preview',
    requestPath: '/templates/template_target_1/preview',
    requiredPermission: 'plantilla.editar',
    sampleBody: { content: '<p>Contenido de muestra</p>' },
  },
  {
    method: 'get',
    openApiPath: '/annexes/{code}/pdf',
    requestPath: '/annexes/FO-01/pdf',
    requiredPermission: 'documento.descargar',
  },
  {
    method: 'get',
    openApiPath: '/stakeholders',
    requestPath: '/stakeholders',
    requiredPermission: 'constituyente.ver',
  },
  {
    method: 'post',
    openApiPath: '/stakeholders',
    requestPath: '/stakeholders',
    requiredPermission: 'constituyente.editar',
    sampleBody: {
      kind: 'PERSON',
      fullName: 'Constituyente de Muestra',
      dni: '45678912',
    },
  },
  {
    method: 'patch',
    openApiPath: '/stakeholders/{id}',
    requestPath: '/stakeholders/stakeholder_target_1',
    requiredPermission: 'constituyente.editar',
    sampleBody: { position: 'Cargo de muestra' },
  },
  {
    method: 'get',
    openApiPath: '/stakeholders/{id}/history',
    requestPath: '/stakeholders/stakeholder_target_1/history',
    requiredPermission: 'constituyente.ver',
  },
  {
    method: 'post',
    openApiPath: '/stakeholders/{id}/void',
    requestPath: '/stakeholders/stakeholder_target_1/void',
    requiredPermission: 'constituyente.editar',
    sampleBody: { reason: 'Motivo de muestra para prueba de permiso' },
  },
  {
    method: 'get',
    openApiPath: '/stakeholder-lists',
    requestPath: '/stakeholder-lists',
    requiredPermission: 'constituyente.ver',
  },
  {
    method: 'post',
    openApiPath: '/stakeholder-lists',
    requestPath: '/stakeholder-lists',
    requiredPermission: 'constituyente.editar',
    sampleBody: {
      type: 'EMPLOYER',
      year: 2027,
    },
  },
  {
    method: 'post',
    openApiPath: '/stakeholder-lists/{id}/members',
    requestPath: '/stakeholder-lists/stakeholder_list_target_1/members',
    requiredPermission: 'constituyente.editar',
    sampleBody: {
      stakeholderId: 'stakeholder_target_1',
    },
  },
  {
    method: 'patch',
    openApiPath: '/stakeholder-lists/{id}/members/{memberId}/representative',
    requestPath:
      '/stakeholder-lists/stakeholder_list_target_1/members/stakeholder_list_member_target_1/representative',
    requiredPermission: 'constituyente.editar',
    sampleBody: {
      representative: 'Carlos Mendoza',
      representativeDni: '70000001',
    },
  },
  {
    method: 'post',
    openApiPath: '/stakeholder-lists/{id}/copy',
    requestPath: '/stakeholder-lists/stakeholder_list_target_1/copy',
    requiredPermission: 'constituyente.editar',
    sampleBody: {
      year: 2028,
    },
  },
  {
    method: 'post',
    openApiPath: '/stakeholder-lists/{id}/import/preview',
    requestPath: '/stakeholder-lists/stakeholder_list_target_1/import/preview',
    requiredPermission: 'constituyente.importar',
  },
  {
    method: 'post',
    openApiPath: '/stakeholder-lists/{id}/import/confirm',
    requestPath: '/stakeholder-lists/stakeholder_list_target_1/import/confirm',
    requiredPermission: 'constituyente.importar',
  },
  {
    method: 'get',
    openApiPath: '/stakeholder-lists/excel-template',
    requestPath: '/stakeholder-lists/excel-template?type=EMPLOYER',
    requiredPermission: 'constituyente.importar',
  },
  {
    method: 'get',
    openApiPath: '/stakeholder-lists/{id}/pdf',
    requestPath: '/stakeholder-lists/stakeholder_list_target_1/pdf',
    requiredPermission: 'documento.descargar',
  },
  {
    method: 'get',
    openApiPath: '/process-executions',
    requestPath: '/process-executions',
    requiredPermission: 'ejecucion.ver',
  },
  {
    method: 'post',
    openApiPath: '/process-executions',
    requestPath: '/process-executions',
    requiredPermission: 'ejecucion.crear',
    sampleBody: {
      type: 'P612',
      year: 2027,
      catalogVersionId: 'cv-1',
    },
  },
  {
    method: 'post',
    openApiPath: '/process-executions/{id}/advance',
    requestPath: '/process-executions/exec-1/advance',
    requiredPermission: 'ejecucion.avanzar',
    sampleBody: {},
  },
  {
    method: 'post',
    openApiPath: '/process-executions/{id}/close',
    requestPath: '/process-executions/exec-1/close',
    requiredPermission: 'ejecucion.cerrar',
    sampleBody: {},
  },
  {
    method: 'post',
    openApiPath: '/process-executions/{id}/void',
    requestPath: '/process-executions/exec-1/void',
    requiredPermission: 'ejecucion.anular',
    sampleBody: { reason: 'Motivo de prueba' },
  },
  {
    method: 'get',
    openApiPath: '/process-executions/{id}/next-transition',
    requestPath: '/process-executions/exec-1/next-transition',
    requiredPermission: 'ejecucion.ver',
  },
  {
    method: 'get',
    openApiPath: '/process-executions/{id}/board',
    requestPath: '/process-executions/exec-1/board',
    requiredPermission: 'ejecucion.ver',
  },
  {
    method: 'get',
    openApiPath: '/process-executions/{id}/schedule',
    requestPath: '/process-executions/exec-1/schedule',
    requiredPermission: 'cronograma.ver',
  },
  {
    method: 'post',
    openApiPath: '/process-executions/{id}/schedule/propose',
    requestPath: '/process-executions/exec-1/schedule/propose',
    requiredPermission: 'cronograma.editar',
    sampleBody: {},
  },
  {
    method: 'put',
    openApiPath: '/process-executions/{id}/schedule',
    requestPath: '/process-executions/exec-1/schedule',
    requiredPermission: 'cronograma.editar',
    sampleBody: { activities: [] },
  },
  {
    method: 'patch',
    openApiPath: '/schedule-activities/{id}/status',
    requestPath: '/schedule-activities/act-1/status',
    requiredPermission: 'cronograma.editar',
    sampleBody: { status: 'IN_PROGRESS' },
  },
  {
    method: 'post',
    openApiPath: '/sessions',
    requestPath: '/sessions',
    requiredPermission: 'sesion.editar',
    sampleBody: {
      stakeholderType: 'EMPLOYER',
      sessionDate: '2026-11-20',
      startTime: '10:00',
      modality: 'IN_PERSON',
      executionIds: ['exec-1'],
    },
  },
  {
    method: 'patch',
    openApiPath: '/sessions/{id}',
    requestPath: '/sessions/sess-1',
    requiredPermission: 'sesion.editar',
    sampleBody: {
      startTime: '11:00',
    },
  },
  {
    method: 'get',
    openApiPath: '/process-executions/{id}/sessions',
    requestPath: '/process-executions/exec-1/sessions',
    requiredPermission: 'sesion.ver',
  },
  {
    method: 'put',
    openApiPath: '/sessions/{id}/attendees',
    requestPath: '/sessions/sess-1/attendees',
    requiredPermission: 'sesion.editar',
    sampleBody: {
      attendees: [],
    },
  },
  {
    method: 'get',
    openApiPath: '/sessions/{id}/attendees',
    requestPath: '/sessions/sess-1/attendees',
    requiredPermission: 'sesion.ver',
  },
  {
    method: 'post',
    openApiPath: '/sessions/{id}/evidences',
    requestPath: '/sessions/sess-1/evidences',
    requiredPermission: 'sesion.editar',
  },
  {
    method: 'post',
    openApiPath: '/sessions/{id}/evidences/links',
    requestPath: '/sessions/sess-1/evidences/links',
    requiredPermission: 'sesion.editar',
  },
  {
    method: 'get',
    openApiPath: '/sessions/{id}/evidences',
    requestPath: '/sessions/sess-1/evidences',
    requiredPermission: 'sesion.ver',
  },
  {
    method: 'post',
    openApiPath: '/sessions/{id}/minutes',
    requestPath: '/sessions/sess-1/minutes',
    requiredPermission: 'acta.editar',
  },
  {
    method: 'get',
    openApiPath: '/sessions/{id}/minutes',
    requestPath: '/sessions/sess-1/minutes',
    requiredPermission: 'acta.ver',
  },
  {
    method: 'patch',
    openApiPath: '/minutes/{id}',
    requestPath: '/minutes/min-1',
    requiredPermission: 'acta.editar',
  },
  {
    method: 'post',
    openApiPath: '/minutes/{id}/review',
    requestPath: '/minutes/min-1/review',
    requiredPermission: 'acta.enviar_revision',
  },
  {
    method: 'post',
    openApiPath: '/minutes/{id}/return',
    requestPath: '/minutes/min-1/return',
    requiredPermission: 'acta.editar',
  },
  {
    method: 'post',
    openApiPath: '/minutes/{id}/sign',
    requestPath: '/minutes/min-1/sign',
    requiredPermission: 'acta.firmar',
  },
  {
    method: 'post',
    openApiPath: '/minutes/{id}/correct',
    requestPath: '/minutes/min-1/correct',
    requiredPermission: 'acta.anular',
  },
  {
    method: 'get',
    openApiPath: '/minutes/{id}',
    requestPath: '/minutes/min-1',
    requiredPermission: 'acta.ver',
  },
  {
    method: 'get',
    openApiPath: '/minutes/{id}/pdf',
    requestPath: '/minutes/min-1/pdf',
    requiredPermission: 'documento.descargar',
  },
  {
    method: 'get',
    openApiPath: '/minutes/{id}/signed-pdf',
    requestPath: '/minutes/min-1/signed-pdf',
    requiredPermission: 'documento.descargar',
  },
  {
    method: 'delete',
    openApiPath: '/evidences/{id}',
    requestPath: '/evidences/ev-1',
    requiredPermission: 'sesion.editar',
  },
  {
    method: 'get',
    openApiPath: '/sessions/{id}/convocations',
    requestPath: '/sessions/sess-1/convocations',
    requiredPermission: 'sesion.ver',
  },
  {
    method: 'post',
    openApiPath: '/sessions/{id}/convocations',
    requestPath: '/sessions/sess-1/convocations',
    requiredPermission: 'sesion.editar',
    sampleBody: {
      kind: 'CONVOCATION',
    },
  },
  {
    method: 'post',
    openApiPath: '/sessions/{id}/convocations/retry',
    requestPath: '/sessions/sess-1/convocations/retry',
    requiredPermission: 'sesion.editar',
    sampleBody: {},
  },
  {
    method: 'get',
    openApiPath: '/sessions/{id}/surveys',
    requestPath: '/sessions/sess-1/surveys',
    requiredPermission: 'encuesta.ver',
  },
  {
    method: 'post',
    openApiPath: '/sessions/{id}/surveys',
    requestPath: '/sessions/sess-1/surveys',
    requiredPermission: 'encuesta.editar',
    sampleBody: {
      title: 'Encuesta prueba',
    },
  },
  {
    method: 'patch',
    openApiPath: '/survey-questions/{id}',
    requestPath: '/survey-questions/q-1',
    requiredPermission: 'encuesta.editar',
    sampleBody: {
      text: 'Pregunta prueba',
    },
  },
  {
    method: 'put',
    openApiPath: '/surveys/{id}/order',
    requestPath: '/surveys/survey-1/order',
    requiredPermission: 'encuesta.editar',
    sampleBody: {
      sections: [{ id: 'sec-1', questionIds: ['q-1'] }],
    },
  },
  {
    method: 'post',
    openApiPath: '/surveys/{id}/publish',
    requestPath: '/surveys/survey-1/publish',
    requiredPermission: 'encuesta.publicar',
    sampleBody: {},
  },
  {
    method: 'post',
    openApiPath: '/surveys/{id}/session-link',
    requestPath: '/surveys/survey-1/session-link',
    requiredPermission: 'encuesta.publicar',
    sampleBody: { enabled: true },
  },
  {
    method: 'post',
    openApiPath: '/surveys/{id}/close',
    requestPath: '/surveys/survey-1/close',
    requiredPermission: 'encuesta.cerrar',
    sampleBody: {
      reason: 'Cierre de prueba para cobertura de autorización',
    },
  },
  {
    method: 'get',
    openApiPath: '/surveys/{id}/invitations',
    requestPath: '/surveys/survey-1/invitations',
    requiredPermission: 'encuesta.ver',
  },
  {
    method: 'get',
    openApiPath: '/surveys/{id}/participation',
    requestPath: '/surveys/survey-1/participation',
    requiredPermission: 'encuesta.ver',
  },
  {
    method: 'get',
    openApiPath: '/surveys/{id}/results',
    requestPath: '/surveys/survey-1/results',
    requiredPermission: 'encuesta.ver',
  },
  {
    method: 'post',
    openApiPath: '/surveys/{id}/invitations',
    requestPath: '/surveys/survey-1/invitations',
    requiredPermission: 'invitacion.enviar',
    sampleBody: {},
  },
  {
    method: 'post',
    openApiPath: '/surveys/{id}/invitations/resend',
    requestPath: '/surveys/survey-1/invitations/resend',
    requiredPermission: 'invitacion.reenviar',
    sampleBody: {},
  },
  {
    method: 'post',
    openApiPath: '/invitations/{id}/revoke',
    requestPath: '/invitations/inv-1/revoke',
    requiredPermission: 'invitacion.revocar',
    sampleBody: {},
  },
  {
    method: 'post',
    openApiPath: '/quality-committees',
    requestPath: '/quality-committees',
    requiredPermission: 'comite.editar',
    sampleBody: {
      periodStart: '2027-01-01',
      periodEnd: '2027-12-31',
      members: [{ fullName: 'Ana Torres', degree: 'Dr.', position: 'PRESIDENT' }],
    },
  },
  {
    method: 'get',
    openApiPath: '/quality-committees',
    requestPath: '/quality-committees',
    requiredPermission: 'comite.ver',
  },
  {
    method: 'get',
    openApiPath: '/quality-committees/current',
    requestPath: '/quality-committees/current',
    requiredPermission: 'comite.ver',
  },
  {
    method: 'put',
    openApiPath: '/quality-committees/{id}/members',
    requestPath: '/quality-committees/com-1/members',
    requiredPermission: 'comite.editar',
    sampleBody: {
      members: [{ fullName: 'Ana Torres', degree: 'Dr.', position: 'PRESIDENT' }],
    },
  },
  {
    method: 'post',
    openApiPath: '/study-plans',
    requestPath: '/study-plans',
    requiredPermission: 'academico.editar',
    sampleBody: { curriculumNumber: 4, version: 1 },
  },
  {
    method: 'get',
    openApiPath: '/study-plans',
    requestPath: '/study-plans',
    requiredPermission: 'academico.ver',
  },
  {
    method: 'post',
    openApiPath: '/study-plans/{id}/current',
    requestPath: '/study-plans/sp-1/current',
    requiredPermission: 'academico.editar',
    sampleBody: {},
  },
  {
    method: 'post',
    openApiPath: '/study-plans/{id}/courses',
    requestPath: '/study-plans/sp-1/courses',
    requiredPermission: 'academico.editar',
    sampleBody: { cycle: 1, code: 'SI-101', name: 'Algoritmos', credits: 4 },
  },
  {
    method: 'get',
    openApiPath: '/study-plans/{id}/courses',
    requestPath: '/study-plans/sp-1/courses',
    requiredPermission: 'academico.ver',
  },
  {
    method: 'post',
    openApiPath: '/study-plans/{id}/courses/import',
    requestPath: '/study-plans/sp-1/courses/import?mode=preview',
    requiredPermission: 'academico.importar',
  },
  {
    method: 'get',
    openApiPath: '/study-plans/courses/excel-template',
    requestPath: '/study-plans/courses/excel-template',
    requiredPermission: 'academico.importar',
  },
  {
    method: 'post',
    openApiPath: '/course-offerings',
    requestPath: '/course-offerings',
    requiredPermission: 'academico.editar',
    sampleBody: { courseId: 'c-1', semesterId: 's-1' },
  },
  {
    method: 'patch',
    openApiPath: '/course-offerings/{id}/teacher',
    requestPath: '/course-offerings/off-1/teacher',
    requiredPermission: 'academico.editar',
    sampleBody: { teacherId: 'usr-1' },
  },
  {
    method: 'get',
    openApiPath: '/my-courses',
    requestPath: '/my-courses',
    requiredPermission: 'academico.ver',
  },
  {
    method: 'get',
    openApiPath: '/course-offerings',
    requestPath: '/course-offerings?semesterId=sem-1',
    requiredPermission: 'academico.ver',
  },
  {
    method: 'get',
    openApiPath: '/course-offerings/teachers',
    requestPath: '/course-offerings/teachers',
    requiredPermission: 'academico.editar',
  },
  {
    method: 'get',
    openApiPath: '/course-offerings/enrollments/excel-template',
    requestPath: '/course-offerings/enrollments/excel-template',
    requiredPermission: 'academico.importar',
  },
  {
    method: 'get',
    openApiPath: '/course-offerings/{id}/enrollments',
    requestPath: '/course-offerings/off-1/enrollments',
    requiredPermission: 'academico.ver',
  },
  {
    method: 'post',
    openApiPath: '/course-offerings/{id}/enrollments',
    requestPath: '/course-offerings/off-1/enrollments',
    requiredPermission: 'academico.editar',
    sampleBody: { code: 'TST-0001', fullName: 'Estudiante 1 Prueba' },
  },
  {
    method: 'post',
    openApiPath: '/course-offerings/{id}/enrollments/import',
    requestPath: '/course-offerings/off-1/enrollments/import?mode=preview',
    requiredPermission: 'academico.importar',
  },
  {
    method: 'patch',
    openApiPath: '/enrollments/{id}/status',
    requestPath: '/enrollments/enr-1/status',
    requiredPermission: 'academico.editar',
    sampleBody: { status: 'DISABLED' },
  },
  // HU-053: Matriz de alineamiento (Anexo 8)
  {
    method: 'get',
    openApiPath: '/alignment-matrices/{studyPlanId}',
    requestPath: '/alignment-matrices/sp-1',
    requiredPermission: 'matriz.ver',
  },
  {
    method: 'post',
    openApiPath: '/alignment-matrices',
    requestPath: '/alignment-matrices',
    requiredPermission: 'matriz.editar',
    sampleBody: { studyPlanId: 'sp-1', markScale: ['X'] },
  },
  {
    method: 'put',
    openApiPath: '/alignment-matrices/{id}/marks',
    requestPath: '/alignment-matrices/mat-1/marks',
    requiredPermission: 'matriz.editar',
    sampleBody: { changes: [{ courseId: 'cur-1', attributeId: 'attr-1', mark: 'X' }] },
  },
  {
    method: 'patch',
    openApiPath: '/alignment-matrices/{id}/mark-scale',
    requestPath: '/alignment-matrices/mat-1/mark-scale',
    requiredPermission: 'matriz.editar',
    sampleBody: { markScale: ['I', 'R', 'D'] },
  },
  {
    method: 'get',
    openApiPath: '/alignment-matrices/{id}/pdf',
    requestPath: '/alignment-matrices/mat-1/pdf',
    requiredPermission: 'matriz.ver',
  },
  {
    method: 'get',
    openApiPath: '/plan-assessments',
    requestPath: '/plan-assessments?executionId=exec-1',
    requiredPermission: 'plan_assessment.ver',
  },
  {
    method: 'post',
    openApiPath: '/plan-assessments',
    requestPath: '/plan-assessments',
    requiredPermission: 'plan_assessment.editar',
    sampleBody: { executionId: 'exec-1' },
  },
  {
    method: 'put',
    openApiPath: '/plan-assessments/{id}/items',
    requestPath: '/plan-assessments/pa-1/items',
    requiredPermission: 'plan_assessment.editar',
    sampleBody: { attributeId: 'attr-1', items: [] },
  },
  {
    method: 'post',
    openApiPath: '/plan-assessments/{id}/approve',
    requestPath: '/plan-assessments/pa-1/approve',
    requiredPermission: 'plan_assessment.aprobar',
    sampleBody: {},
  },
  {
    method: 'post',
    openApiPath: '/instruments',
    requestPath: '/instruments',
    requiredPermission: 'instrumento.editar',
    sampleBody: {
      courseOfferingId: 'co-1',
      type: 'RUBRIC',
      title: 'Rúbrica de evaluación',
    },
  },
  {
    method: 'put',
    openApiPath: '/instruments/{id}/criteria',
    requestPath: '/instruments/inst-1/criteria',
    requiredPermission: 'instrumento.editar',
    sampleBody: { criteria: [] },
  },
  {
    method: 'get',
    openApiPath: '/instruments/{id}',
    requestPath: '/instruments/inst-1',
    requiredPermission: 'instrumento.ver',
  },
  {
    method: 'post',
    openApiPath: '/instruments/{id}/copy',
    requestPath: '/instruments/inst-1/copy',
    requiredPermission: 'instrumento.editar',
    sampleBody: { courseOfferingId: 'co-1' },
  },
  {
    method: 'get',
    openApiPath: '/instruments',
    requestPath: '/instruments?examples=true',
    requiredPermission: 'instrumento.ver',
  },
  {
    method: 'get',
    openApiPath: '/instruments/{id}/indicators',
    requestPath: '/instruments/inst-1/indicators',
    requiredPermission: 'instrumento.ver',
  },
  {
    method: 'put',
    openApiPath: '/instruments/{id}/indicators',
    requestPath: '/instruments/inst-1/indicators',
    requiredPermission: 'instrumento.editar',
    sampleBody: { mode: 'ONE_TO_ONE', attributeId: 'attr-1' },
  },
  {
    method: 'get',
    openApiPath: '/instruments/pending-approval',
    requestPath: '/instruments/pending-approval',
    requiredPermission: 'instrumento.aprobar',
  },
  {
    method: 'post',
    openApiPath: '/instruments/{id}/submit',
    requestPath: '/instruments/inst-1/submit',
    requiredPermission: 'instrumento.enviar',
    sampleBody: {},
  },
  {
    method: 'post',
    openApiPath: '/instruments/{id}/observe',
    requestPath: '/instruments/inst-1/observe',
    requiredPermission: 'instrumento.observar',
    sampleBody: { comment: 'Precisar criterio 1.' },
  },
  {
    method: 'post',
    openApiPath: '/instruments/{id}/approve',
    requestPath: '/instruments/inst-1/approve',
    requiredPermission: 'instrumento.aprobar',
    sampleBody: {},
  },
  {
    method: 'post',
    openApiPath: '/course-offerings/{id}/measurements',
    requestPath: '/course-offerings/offering-1/measurements',
    requiredPermission: 'medicion.registrar',
    sampleBody: { instrumentId: 'inst-1' },
  },
  {
    method: 'get',
    openApiPath: '/course-offerings/{id}/instruments/{instrumentId}/measurement',
    requestPath: '/course-offerings/offering-1/instruments/inst-1/measurement',
    requiredPermission: 'medicion.ver',
  },
  {
    method: 'put',
    openApiPath: '/measurements/{id}/records/{studentId}',
    requestPath: '/measurements/meas-1/records/stu-1',
    requiredPermission: 'medicion.registrar',
    sampleBody: { scores: [{ criterionId: 'crit-1', levelId: 'lvl-1' }] },
  },
  {
    method: 'post',
    openApiPath: '/measurements/{id}/records/{studentId}/not-evaluated',
    requestPath: '/measurements/meas-1/records/stu-1/not-evaluated',
    requiredPermission: 'medicion.registrar',
    sampleBody: { reason: 'DID_NOT_SUBMIT' },
  },
  {
    method: 'post',
    openApiPath: '/measurements/{id}/submit',
    requestPath: '/measurements/meas-1/submit',
    requiredPermission: 'medicion.enviar',
    sampleBody: {},
  },
  {
    method: 'post',
    openApiPath: '/measurements/{id}/return',
    requestPath: '/measurements/meas-1/return',
    requiredPermission: 'medicion.devolver',
    sampleBody: { observations: 'Revisar el criterio 2.' },
  },
  {
    method: 'post',
    openApiPath: '/measurements/{id}/review',
    requestPath: '/measurements/meas-1/review',
    requiredPermission: 'medicion.revisar',
    sampleBody: {},
  },
  {
    method: 'get',
    openApiPath: '/measurements/{id}/annex-11',
    requestPath: '/measurements/meas-1/annex-11',
    requiredPermission: 'medicion.ver',
  },
  {
    method: 'get',
    openApiPath: '/measurements/{id}/annex-11/pdf',
    requestPath: '/measurements/meas-1/annex-11/pdf',
    requiredPermission: 'medicion.ver',
  },
  {
    method: 'get',
    openApiPath: '/measurements/pending-review',
    requestPath: '/measurements/pending-review',
    requiredPermission: 'medicion.revisar',
  },
  {
    method: 'get',
    openApiPath: '/auditoria',
    requestPath: '/auditoria',
    requiredPermission: 'auditoria.ver',
  },
  {
    method: 'get',
    openApiPath: '/auditoria/actores',
    requestPath: '/auditoria/actores',
    requiredPermission: 'auditoria.ver',
  },
  {
    method: 'post',
    openApiPath: '/auditoria/verificar',
    requestPath: '/auditoria/verificar',
    requiredPermission: 'auditoria.ver',
  },
  {
    method: 'post',
    openApiPath: '/backups',
    requestPath: '/backups',
    requiredPermission: 'backup.ejecutar',
  },
  {
    method: 'get',
    openApiPath: '/backups',
    requestPath: '/backups',
    requiredPermission: 'backup.descargar',
  },
  {
    method: 'get',
    openApiPath: '/backups/{id}/descarga',
    requestPath: '/backups/backup-1/descarga',
    requiredPermission: 'backup.descargar',
  },
  {
    method: 'get',
    openApiPath: '/dashboard',
    requestPath: '/dashboard',
    requiredPermission: 'reporte.ver',
  },
  {
    method: 'get',
    openApiPath: '/results/graduate-attributes',
    requestPath: '/results/graduate-attributes?semester=2026-I',
    requiredPermission: 'resultado.ver',
  },
  {
    method: 'get',
    openApiPath: '/results/graduate-attributes/{attributeId}/history',
    requestPath: '/results/graduate-attributes/ag-1/history',
    requiredPermission: 'resultado.ver',
  },
  {
    method: 'get',
    openApiPath: '/results/graduate-attributes/below-target',
    requestPath: '/results/graduate-attributes/below-target?semester=2026-I',
    requiredPermission: 'resultado.ver',
  },
  {
    method: 'post',
    openApiPath: '/results/graduate-attributes/recalculate',
    requestPath: '/results/graduate-attributes/recalculate',
    requiredPermission: 'resultado.recalcular',
    sampleBody: { semester: '2026-I', baseVersion: 0 },
  },
  {
    method: 'post',
    openApiPath: '/improvement-actions',
    requestPath: '/improvement-actions',
    requiredPermission: 'accion_mejora.editar',
    sampleBody: {
      sourceType: 'ATTRIBUTE_RESULT',
      attributeResultId: 'res-1',
      name: 'Reforzar bases de datos',
      description: 'Actualizar el sílabo',
      attributeIds: ['ag-1'],
      objectiveIds: ['oe-1'],
      deadline: '2099-06-30',
      resources: 'Laboratorio',
      goals: 'Llegar al 70 %',
      responsibleMemberId: 'member-1',
    },
  },
  {
    method: 'get',
    openApiPath: '/improvement-actions',
    requestPath: '/improvement-actions',
    requiredPermission: 'accion_mejora.ver',
  },
  {
    method: 'get',
    openApiPath: '/improvement-actions/{id}',
    requestPath: '/improvement-actions/action-1',
    requiredPermission: 'accion_mejora.ver',
  },
  {
    method: 'post',
    openApiPath: '/improvement-actions/{id}/advance',
    requestPath: '/improvement-actions/action-1/advance',
    requiredPermission: 'accion_mejora.avanzar',
    sampleBody: { targetStatus: 'IN_PROGRESS' },
  },
  {
    method: 'post',
    openApiPath: '/improvement-actions/{id}/follow-ups',
    requestPath: '/improvement-actions/action-1/follow-ups',
    requiredPermission: 'accion_mejora.avanzar',
    sampleBody: {
      progressPercent: 40,
      comment: 'Se actualizó el sílabo',
      evidences: [{ url: 'https://example.com/silabo', description: 'Sílabo actualizado' }],
    },
  },
  {
    method: 'post',
    openApiPath: '/improvement-actions/{id}/report',
    requestPath: '/improvement-actions/action-1/report',
    requiredPermission: 'accion_mejora.avanzar',
    sampleBody: {
      summary: 'Se actualizó el sílabo',
      results: 'Cobertura del 100 %',
      evidences: [{ url: 'https://example.com/informe', description: 'Informe final' }],
    },
  },
  {
    method: 'post',
    openApiPath: '/improvement-actions/{id}/impact-evaluation',
    requestPath: '/improvement-actions/action-1/impact-evaluation',
    requiredPermission: 'accion_mejora.avanzar',
    sampleBody: { assessment: 'El indicador mejoró en el semestre' },
  },
  {
    method: 'post',
    openApiPath: '/improvement-plans',
    requestPath: '/improvement-plans',
    requiredPermission: 'plan_mejora.editar',
    sampleBody: {
      year: 2027,
      actionIds: ['action-1'],
    },
  },
  {
    method: 'post',
    openApiPath: '/improvement-plans/{id}/approval',
    requestPath: '/improvement-plans/plan-1/approval',
    requiredPermission: 'plan_mejora.editar',
    sampleBody: {
      resolutionId: 'res-1',
    },
  },
  {
    method: 'post',
    openApiPath: '/improvement-plans/{id}/close',
    requestPath: '/improvement-plans/plan-1/close',
    requiredPermission: 'plan_mejora.editar',
    sampleBody: {},
  },
  {
    method: 'get',
    openApiPath: '/improvement-plans',
    requestPath: '/improvement-plans',
    requiredPermission: 'plan_mejora.ver',
  },
  {
    method: 'get',
    openApiPath: '/improvement-plans/{id}',
    requestPath: '/improvement-plans/plan-1',
    requiredPermission: 'plan_mejora.ver',
  },
  {
    method: 'get',
    openApiPath: '/improvement-plans/{id}/annex-4/pdf',
    requestPath: '/improvement-plans/plan-1/annex-4/pdf',
    requiredPermission: 'documento.descargar',
  },
];

describe('Protected Endpoints 403 Coverage & OpenAPI Drift Guard (PostgreSQL real, HU-008, T-008-06, CA1, RF-008, RNF-009, D11)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-protected-endpoints',
  });

  const emailSender = new InMemoryEmailSender();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        unitOfWork: uow,
        auditLogger: auditServices.auditLogger,
        dbProvider: uow,
        env,
        emailSender,
      });
    },
  });

  beforeEach(async () => {
    emailSender.clear();
    await seedAuthorizationFast(prisma);
  });

  it('covers every bearerAuth operation in openapi.json (drift guard, D11)', () => {
    const raw = fs.readFileSync(openApiPath, 'utf8');
    const spec = JSON.parse(raw) as {
      paths: Record<string, Record<string, { security?: Array<Record<string, unknown>> }>>;
    };

    const bearerOperationsInSpec: string[] = [];
    for (const [pathKey, pathItem] of Object.entries(spec.paths)) {
      for (const [methodKey, op] of Object.entries(pathItem)) {
        const hasBearer = op.security?.some((sec) =>
          Object.prototype.hasOwnProperty.call(sec, 'bearerAuth'),
        );
        if (hasBearer) {
          const key = `${methodKey.toUpperCase()} ${pathKey}`;
          if (!SELF_AUTHENTICATED_OPERATIONS.has(key)) {
            bearerOperationsInSpec.push(key);
          }
        }
      }
    }

    const coveredOperations = PROTECTED_ENDPOINTS.map(
      (ep) => `${ep.method.toUpperCase()} ${ep.openApiPath}`,
    );

    expect(coveredOperations.sort()).toEqual(bearerOperationsInSpec.sort());
  });

  it('forbids every protected endpoint for an actor without grants and records ACCESS_DENIED (CA1)', async () => {
    const actorWithoutGrants = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: [],
    });

    for (const endpoint of PROTECTED_ENDPOINTS) {
      await expectForbiddenWithoutPermission({
        app,
        prisma,
        method: endpoint.method,
        path: endpoint.requestPath,
        authHeader: actorWithoutGrants.authHeader,
        actorId: actorWithoutGrants.user.id,
        expectedPermission: endpoint.requiredPermission,
        ...(endpoint.sampleBody !== undefined ? { body: endpoint.sampleBody } : {}),
      });
    }

    const verification = await auditServices.chainVerifier.verify();
    expect(verification).toEqual({
      valid: true,
      checked: PROTECTED_ENDPOINTS.length,
    });
  }, 30_000);
});
