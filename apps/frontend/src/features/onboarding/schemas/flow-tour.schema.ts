import { ONBOARDING_MILESTONE_KEYS } from '@sigoa/shared';
import { z } from 'zod';
import { PAGE_ANCHORS } from '../content/page-anchors';
import {
  tourRequirementSchema,
  tourTextSchema,
  TOUR_TEXT_MAX,
  TOUR_TITLE_MAX,
} from './role-tour.schema';

/** Pasos máximos de un recorrido de flujo: introducción, hasta seis acciones y cierre (D13). */
export const MAX_FLOW_STEPS = 8;

const flowRoleSchema = z.enum(['ADMINISTRATOR', 'PRESIDENT', 'MEMBER', 'TEACHER', 'EVERYONE']);
const anchorIds = Object.keys(PAGE_ANCHORS) as [
  keyof typeof PAGE_ANCHORS,
  ...(keyof typeof PAGE_ANCHORS)[],
];

const statusTextSchema = tourTextSchema.pipe(z.string().max(120));

export const flowTourStepSchema = z
  .object({
    id: z.string().min(1).max(40),
    roles: z.array(flowRoleSchema).min(1).max(4),
    title: tourTextSchema.pipe(z.string().max(TOUR_TITLE_MAX)),
    text: tourTextSchema.pipe(z.string().max(TOUR_TEXT_MAX)),
    kind: z.enum(['intro', 'step', 'closing']).optional(),
    screen: z.string().startsWith('/').optional(),
    anchor: z.enum(anchorIds).optional(),
    status: z
      .object({
        key: z.enum(ONBOARDING_MILESTONE_KEYS),
        done: statusTextSchema,
        pending: statusTextSchema,
      })
      .strict()
      .optional(),
    target: z
      .discriminatedUnion('kind', [
        z.object({ kind: z.literal('nav'), href: z.string().startsWith('/') }).strict(),
        z.object({ kind: z.literal('center') }).strict(),
      ])
      .optional(),
    requires: tourRequirementSchema.optional(),
  })
  .strict();

export const flowTourSchema = z
  .object({
    id: z.string().regex(/^F\d$/),
    title: z.string().min(1).max(60),
    screens: z.array(z.string().startsWith('/')).min(1).max(8),
    screenRequires: z.record(z.string(), tourRequirementSchema).optional(),
    steps: z.array(flowTourStepSchema).min(2).max(MAX_FLOW_STEPS),
  })
  .strict()
  .superRefine((tour, ctx) => {
    tour.steps.forEach((step, index) => {
      const path = ['steps', index];
      const screen = step.screen ?? (step.target?.kind === 'nav' ? step.target.href : undefined);
      const isEdge = step.kind === 'intro' || step.kind === 'closing';
      if (step.kind === 'intro' && index !== 0) {
        ctx.addIssue({ code: 'custom', path, message: 'La introducción va primero' });
      }
      if (step.kind === 'closing' && index !== tour.steps.length - 1) {
        ctx.addIssue({ code: 'custom', path, message: 'El cierre va al final' });
      }
      if (!screen && !isEdge && step.target?.kind !== 'center') {
        ctx.addIssue({
          code: 'custom',
          path,
          message: 'Un paso sin pantalla debe ser intro o cierre',
        });
      }
      if (step.kind === 'step' && step.target?.kind === 'center' && !step.screen) {
        ctx.addIssue({
          code: 'custom',
          path,
          message: 'Solo la introducción y el cierre van centrados',
        });
      }
      if (step.anchor) {
        const anchorScreen = PAGE_ANCHORS[step.anchor].screen;
        if (step.screen !== anchorScreen) {
          ctx.addIssue({
            code: 'custom',
            path: [...path, 'anchor'],
            message: `El ancla «${step.anchor}» pertenece a ${anchorScreen}`,
          });
        }
      }
      if (step.screen && !tour.screens.includes(step.screen)) {
        ctx.addIssue({
          code: 'custom',
          path: [...path, 'screen'],
          message: 'La pantalla no está en screens',
        });
      }
    });
  });
