import { z } from 'zod';
import {
  tourRequirementSchema,
  tourTextSchema,
  TOUR_TEXT_MAX,
  TOUR_TITLE_MAX,
} from './role-tour.schema';

export const MAX_FLOW_STEPS = 6;

const flowRoleSchema = z.enum(['ADMINISTRATOR', 'PRESIDENT', 'MEMBER', 'TEACHER', 'EVERYONE']);

export const flowTourStepSchema = z
  .object({
    id: z.string().min(1).max(40),
    roles: z.array(flowRoleSchema).min(1).max(4),
    title: tourTextSchema.pipe(z.string().max(TOUR_TITLE_MAX)),
    text: tourTextSchema.pipe(z.string().max(TOUR_TEXT_MAX)),
    target: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('nav'), href: z.string().startsWith('/') }).strict(),
      z.object({ kind: z.literal('center') }).strict(),
    ]),
    requires: tourRequirementSchema.optional(),
  })
  .strict();

export const flowTourSchema = z
  .object({
    id: z.string().regex(/^F\d$/),
    title: z.string().min(1).max(60),
    screens: z.array(z.string().startsWith('/')).min(1).max(6),
    steps: z.array(flowTourStepSchema).min(2).max(MAX_FLOW_STEPS),
  })
  .strict();
