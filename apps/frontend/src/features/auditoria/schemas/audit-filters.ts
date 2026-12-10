import {
  AUDIT_ACTOR_MAX_LENGTH,
  AUDIT_ENTITY_MAX_LENGTH,
  auditActionSchema,
  type AuditLogQueryDto,
} from '@sigoa/shared';
import { z } from 'zod';
import type { GetAuditLogParams } from '../api/get-audit-log';

const dateField = z.union([
  z.literal(''),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ingresa una fecha válida'),
]);

/** Formulario de filtros; los campos vacíos significan «sin filtro». */
export const auditFiltersFormSchema = z
  .object({
    actor: z
      .string()
      .trim()
      .max(AUDIT_ACTOR_MAX_LENGTH, `Máximo ${AUDIT_ACTOR_MAX_LENGTH} caracteres`),
    entity: z
      .string()
      .trim()
      .max(AUDIT_ENTITY_MAX_LENGTH, `Máximo ${AUDIT_ENTITY_MAX_LENGTH} caracteres`),
    action: z.union([z.literal(''), auditActionSchema]),
    from: dateField,
    to: dateField,
  })
  .refine((values) => !values.from || !values.to || values.from <= values.to, {
    path: ['to'],
    message: 'La fecha final no puede ser anterior a la inicial',
  });

export type AuditFiltersFormValues = z.infer<typeof auditFiltersFormSchema>;

export const EMPTY_AUDIT_FILTERS: AuditFiltersFormValues = {
  actor: '',
  entity: '',
  action: '',
  from: '',
  to: '',
};

/** Filtros aplicados a la consulta (sin paginación). */
export type AppliedAuditFilters = Omit<GetAuditLogParams, 'page' | 'pageSize'>;

export function toAppliedFilters(values: AuditFiltersFormValues): AppliedAuditFilters {
  return {
    ...(values.actor ? { actor: values.actor } : {}),
    ...(values.entity ? { entity: values.entity } : {}),
    ...(values.action ? { action: values.action as AuditLogQueryDto['action'] } : {}),
    ...(values.from ? { from: values.from } : {}),
    ...(values.to ? { to: values.to } : {}),
  };
}
