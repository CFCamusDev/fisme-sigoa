import { onboardingMilestoneKeySchema } from '@sigoa/shared';
import { z } from 'zod';
import { MAX_TOUR_STEPS } from '../lib/build-role-tour';

export const TOUR_TITLE_MAX = 60;
export const TOUR_TEXT_MAX = 400;

/** Cifras de parámetros que un texto no debe fijar (RN-005, D7): porcentajes, decimales y puntos. */
const FIXED_FIGURE = /\d+(?:[.,]\d+)?\s*%|\b0[.,]\d+\b|\b\d+\s*(?:puntos|pts)\b/i;

export const tourTextSchema = z
  .string()
  .min(1)
  .refine((value) => !FIXED_FIGURE.test(value), {
    message: 'El texto no debe fijar cifras de parámetros (RN-005).',
  });

const permissionCodeSchema = z.string().regex(/^[a-z_]+\.[a-z_]+$/);

export const tourRequirementSchema = z
  .object({ permission: permissionCodeSchema, scope: z.enum(['GLOBAL', 'OWN']) })
  .strict();

export const tourTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('nav'), href: z.string().startsWith('/') }).strict(),
  z.object({ kind: z.literal('region'), name: z.literal('help-menu') }).strict(),
  z.object({ kind: z.literal('center') }).strict(),
]);

export const roleTourStepSchema = z
  .object({
    id: z.string().min(1).max(40),
    target: tourTargetSchema,
    title: tourTextSchema.pipe(z.string().max(TOUR_TITLE_MAX)),
    text: tourTextSchema.pipe(z.string().max(TOUR_TEXT_MAX)),
    requires: tourRequirementSchema.optional(),
    needs: z.array(onboardingMilestoneKeySchema).max(4).optional(),
    link: z.object({ href: z.string().startsWith('/'), label: z.string().min(1) }).optional(),
  })
  .strict();

export const roleTourSchema = z
  .object({
    profile: z.enum(['ADMINISTRATOR', 'PRESIDENT', 'MEMBER', 'TEACHER', 'READER']),
    steps: z.array(roleTourStepSchema).min(1).max(MAX_TOUR_STEPS),
  })
  .strict();
