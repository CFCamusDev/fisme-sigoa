import { z } from 'zod';

export const COURSE_OFFERING_GROUP_MAX = 10;
export const COURSE_OFFERING_ID_MAX_LENGTH = 64;
export const COURSE_OFFERING_PAGE_SIZE_DEFAULT = 20;
export const COURSE_OFFERING_PAGE_SIZE_MAX = 100;

export const COURSE_OFFERING_GROUP_PATTERN = /^[A-Za-z0-9]+$/;

const requiredIdSchema = (label: string) =>
  z
    .string({ message: `Indica ${label}` })
    .trim()
    .min(1, `El identificador de ${label} es obligatorio`)
    .max(
      COURSE_OFFERING_ID_MAX_LENGTH,
      `El identificador de ${label} no puede superar ${COURSE_OFFERING_ID_MAX_LENGTH} caracteres`,
    );

export const openCourseOfferingRequestSchema = z
  .object({
    courseId: requiredIdSchema('el curso'),
    semesterId: requiredIdSchema('el semestre'),
    group: z
      .string({ message: 'El grupo debe ser texto' })
      .trim()
      .min(1, 'El grupo no puede estar vacío')
      .max(
        COURSE_OFFERING_GROUP_MAX,
        `El grupo no puede superar ${COURSE_OFFERING_GROUP_MAX} caracteres`,
      )
      .regex(COURSE_OFFERING_GROUP_PATTERN, 'El grupo solo puede contener letras y números')
      .optional(),
    teacherId: requiredIdSchema('el docente').nullable().optional(),
  })
  .strict();

export type OpenCourseOfferingRequest = z.infer<typeof openCourseOfferingRequestSchema>;

export const assignTeacherRequestSchema = z
  .object({
    teacherId: requiredIdSchema('el docente'),
  })
  .strict();

export type AssignTeacherRequest = z.infer<typeof assignTeacherRequestSchema>;

export const courseOfferingParamsSchema = z
  .object({
    id: requiredIdSchema('la apertura del curso'),
  })
  .strict();

export type CourseOfferingParams = z.infer<typeof courseOfferingParamsSchema>;

export const courseOfferingCourseSummarySchema = z
  .object({
    id: z.string(),
    code: z.string(),
    name: z.string(),
    cycle: z.number().int(),
    credits: z.number().int(),
  })
  .strict();

export const courseOfferingSemesterSummarySchema = z
  .object({
    id: z.string(),
    code: z.string(),
  })
  .strict();

export const assignableTeacherSchema = z
  .object({
    id: z.string(),
    fullName: z.string(),
  })
  .strict();

export type AssignableTeacherDto = z.infer<typeof assignableTeacherSchema>;

export const courseOfferingSchema = z
  .object({
    id: z.string(),
    course: courseOfferingCourseSummarySchema,
    semester: courseOfferingSemesterSummarySchema,
    group: z.string(),
    teacher: assignableTeacherSchema.nullable(),
    updatedAt: z.string().datetime(),
  })
  .strict();

export type CourseOfferingDto = z.infer<typeof courseOfferingSchema>;

const paginationFields = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(COURSE_OFFERING_PAGE_SIZE_MAX)
    .default(COURSE_OFFERING_PAGE_SIZE_DEFAULT),
};

export const myCoursesQuerySchema = z
  .object({
    semesterId: requiredIdSchema('el semestre').optional(),
    ...paginationFields,
  })
  .strict();

export type MyCoursesQuery = z.infer<typeof myCoursesQuerySchema>;

export const myCoursesResponseSchema = z
  .object({
    items: z.array(courseOfferingSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
  })
  .strict();

export type MyCoursesResponse = z.infer<typeof myCoursesResponseSchema>;

export const courseOfferingListQuerySchema = z
  .object({
    semesterId: requiredIdSchema('el semestre'),
    ...paginationFields,
  })
  .strict();

export type CourseOfferingListQuery = z.infer<typeof courseOfferingListQuerySchema>;

export const courseOfferingListResponseSchema = myCoursesResponseSchema;

export type CourseOfferingListResponse = z.infer<typeof courseOfferingListResponseSchema>;

export const assignableTeacherListQuerySchema = z
  .object({
    ...paginationFields,
  })
  .strict();

export type AssignableTeacherListQuery = z.infer<typeof assignableTeacherListQuerySchema>;

export const assignableTeacherListResponseSchema = z
  .object({
    items: z.array(assignableTeacherSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
  })
  .strict();

export type AssignableTeacherListResponse = z.infer<typeof assignableTeacherListResponseSchema>;
