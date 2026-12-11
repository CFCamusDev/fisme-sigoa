import { z } from 'zod';
import { tourTextSchema } from './role-tour.schema';

export const glossaryTermSchema = z
  .object({
    id: z
      .string()
      .regex(/^[a-z0-9-]+$/)
      .max(40),
    term: z.string().min(1).max(80),
    definition: tourTextSchema.pipe(z.string().min(10).max(320)),
    aliases: z.array(z.string().min(1).max(60)).max(6),
    group: z.enum(['Conceptos', 'Medición', 'Documentos', 'Anexos', 'Estados']),
  })
  .strict();

export const glossarySchema = z
  .array(glossaryTermSchema)
  .min(1)
  .superRefine((terms, context) => {
    const seen = new Set<string>();
    terms.forEach((entry, index) => {
      if (seen.has(entry.id)) {
        context.addIssue({ code: 'custom', path: [index, 'id'], message: 'id repetido' });
      }
      seen.add(entry.id);
    });
  });
