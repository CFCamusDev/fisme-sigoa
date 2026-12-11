import { ONBOARDING_MILESTONE_KEYS } from '@sigoa/shared';
import { z } from 'zod';
import { PAGE_ANCHORS } from '../content/page-anchors';
import {
  tourRequirementSchema,
  tourTextSchema,
  TOUR_TEXT_MAX,
  TOUR_TITLE_MAX,
} from './role-tour.schema';

/** Pasos máximos de un recorrido de flujo: introducción, hasta siete acciones y cierre (D13, D4-2). */
export const MAX_FLOW_STEPS = 9;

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
    requires: tourRequirementSchema.optional(),
    opensNext: z.literal(true).optional(),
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
      const isEdge = step.kind === 'intro' || step.kind === 'closing';
      if (step.kind === 'intro' && index !== 0) {
        ctx.addIssue({ code: 'custom', path, message: 'La introducción va primero' });
      }
      if (step.kind === 'closing' && index !== tour.steps.length - 1) {
        ctx.addIssue({ code: 'custom', path, message: 'El cierre va al final' });
      }
      if (!step.screen && !isEdge) {
        ctx.addIssue({
          code: 'custom',
          path,
          message:
            'Solo la introducción y el cierre van centrados: los demás pasos llevan pantalla',
        });
      }
      if (isEdge && (step.screen || step.anchor || step.status || step.requires)) {
        ctx.addIssue({
          code: 'custom',
          path,
          message: 'La introducción y el cierre no llevan pantalla',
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
      if (step.opensNext) {
        const next = tour.steps[index + 1];
        if (!step.screen || !next?.screen || next.screen === step.screen) {
          ctx.addIssue({
            code: 'custom',
            path: [...path, 'opensNext'],
            message: 'opensNext necesita un paso siguiente en otra pantalla del recorrido',
          });
        } else if (!tour.screens.includes(next.screen)) {
          ctx.addIssue({
            code: 'custom',
            path: [...path, 'opensNext'],
            message: 'La pantalla del paso siguiente no está en screens',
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
