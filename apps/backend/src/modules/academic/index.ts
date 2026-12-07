import { Router, type RequestHandler } from 'express';
import type { AuditLogger } from '../../shared/audit/audit-logger.js';
import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import type { UnitOfWork } from '../../shared/unit-of-work/unit-of-work.js';
import { AssignCourseOfferingTeacherUseCase } from './application/assign-course-offering-teacher.js';
import { DownloadCourseImportTemplateUseCase } from './application/download-course-import-template.js';
import { DownloadEnrollmentImportTemplateUseCase } from './application/download-enrollment-import-template.js';
import { ImportCoursesUseCase } from './application/import-courses.js';
import { ListAssignableTeachersUseCase } from './application/list-assignable-teachers.js';
import { ListCourseOfferingsUseCase } from './application/list-course-offerings.js';
import { ListCoursesUseCase } from './application/list-courses.js';
import { ListEnrollmentsUseCase } from './application/list-enrollments.js';
import { ListMyCoursesUseCase } from './application/list-my-courses.js';
import { ListStudyPlansUseCase } from './application/list-study-plans.js';
import { MarkStudyPlanCurrentUseCase } from './application/mark-study-plan-current.js';
import { OpenCourseOfferingUseCase } from './application/open-course-offering.js';
import { ChangeEnrollmentStatusUseCase } from './application/change-enrollment-status.js';
import { ImportEnrollmentUseCase } from './application/import-enrollment.js';
import { RegisterCourseUseCase } from './application/register-course.js';
import { RegisterEnrollmentUseCase } from './application/register-enrollment.js';
import { RegisterStudyPlanUseCase } from './application/register-study-plan.js';
import type { StudyPlanPermissionChecker } from './domain/ports/study-plan-permission-checker.js';
import { ExcelJsCourseImportFileReader } from './infrastructure/excel/exceljs-course-import-file-reader.js';
import { ExcelJsCourseImportTemplateBuilder } from './infrastructure/excel/exceljs-course-import-template-builder.js';
import { ExcelJsEnrollmentImportFileReader } from './infrastructure/excel/exceljs-enrollment-import-file-reader.js';
import { ExcelJsEnrollmentImportTemplateBuilder } from './infrastructure/excel/exceljs-enrollment-import-template-builder.js';
import { CourseOfferingController } from './infrastructure/http/course-offering.controller.js';
import {
  createCourseOfferingsRouter,
  createMyCoursesRouter,
} from './infrastructure/http/course-offering.routes.js';
import { CourseController } from './infrastructure/http/course.controller.js';
import { createCourseRouter } from './infrastructure/http/course.routes.js';
import { EnrollmentController } from './infrastructure/http/enrollment.controller.js';
import {
  createCourseOfferingEnrollmentsRouter,
  createEnrollmentsRouter,
} from './infrastructure/http/enrollment.routes.js';
import { StudyPlanController } from './infrastructure/http/study-plan.controller.js';
import {
  createStudyPlanRouter,
  type AcademicRoutePermissionScope,
} from './infrastructure/http/study-plan.routes.js';
import { PrismaCourseOfferingRepository } from './infrastructure/prisma/prisma-course-offering-repository.js';
import { PrismaCourseRepository } from './infrastructure/prisma/prisma-course-repository.js';
import { PrismaEnrollmentRepository } from './infrastructure/prisma/prisma-enrollment-repository.js';
import { PrismaSemesterReader } from './infrastructure/prisma/prisma-semester-reader.js';
import { PrismaStudentRepository } from './infrastructure/prisma/prisma-student-repository.js';
import { PrismaStudyPlanProgramResolver } from './infrastructure/prisma/prisma-study-plan-program-resolver.js';
import { PrismaStudyPlanRepository } from './infrastructure/prisma/prisma-study-plan-repository.js';
import { PrismaTeacherDirectory } from './infrastructure/prisma/prisma-teacher-directory.js';

export interface AcademicModuleDependencies {
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly dbProvider: DbProvider;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (
    permission: string,
    scope?: AcademicRoutePermissionScope,
  ) => RequestHandler;
  readonly permissionChecker: StudyPlanPermissionChecker;
  readonly clock?: () => Date;
}

export function createAcademicModule(deps?: AcademicModuleDependencies): Router {
  if (!deps) {
    return Router();
  }

  const studyPlanRepository = new PrismaStudyPlanRepository(deps.dbProvider);
  const courseRepository = new PrismaCourseRepository(deps.dbProvider);
  const programResolver = new PrismaStudyPlanProgramResolver(deps.dbProvider);

  const registerStudyPlanUseCase = new RegisterStudyPlanUseCase({
    studyPlanRepository,
    programResolver,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const markStudyPlanCurrentUseCase = new MarkStudyPlanCurrentUseCase({
    studyPlanRepository,
    programResolver,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const listStudyPlansUseCase = new ListStudyPlansUseCase({
    studyPlanRepository,
    programResolver,
    permissionChecker: deps.permissionChecker,
  });

  const registerCourseUseCase = new RegisterCourseUseCase({
    studyPlanRepository,
    courseRepository,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const listCoursesUseCase = new ListCoursesUseCase({
    studyPlanRepository,
    courseRepository,
    permissionChecker: deps.permissionChecker,
  });

  const courseFileReader = new ExcelJsCourseImportFileReader();
  const courseTemplateBuilder = new ExcelJsCourseImportTemplateBuilder();

  const importCoursesUseCase = new ImportCoursesUseCase({
    studyPlanRepository,
    courseRepository,
    fileReader: courseFileReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const downloadCourseImportTemplateUseCase = new DownloadCourseImportTemplateUseCase({
    templateBuilder: courseTemplateBuilder,
    permissionChecker: deps.permissionChecker,
  });

  const controller = new StudyPlanController({
    registerStudyPlanUseCase,
    markStudyPlanCurrentUseCase,
    listStudyPlansUseCase,
  });

  const courseController = new CourseController({
    registerCourseUseCase,
    listCoursesUseCase,
    importCoursesUseCase,
    downloadCourseImportTemplateUseCase,
  });

  const router = Router();
  router.use(
    createStudyPlanRouter({
      controller,
      authenticate: deps.authenticate,
      requirePermission: deps.requirePermission,
    }),
  );
  router.use(
    createCourseRouter({
      controller: courseController,
      authenticate: deps.authenticate,
      requirePermission: deps.requirePermission,
    }),
  );

  return router;
}

export interface CourseOfferingModuleRouters {
  readonly courseOfferingsRouter: Router;
  readonly myCoursesRouter: Router;
}

export function createCourseOfferingModule(
  deps?: AcademicModuleDependencies,
): CourseOfferingModuleRouters {
  if (!deps) {
    return {
      courseOfferingsRouter: Router(),
      myCoursesRouter: Router(),
    };
  }

  const courseRepository = new PrismaCourseRepository(deps.dbProvider);
  const semesterReader = new PrismaSemesterReader(deps.dbProvider);
  const teacherDirectory = new PrismaTeacherDirectory(deps.dbProvider);
  const courseOfferingRepository = new PrismaCourseOfferingRepository(deps.dbProvider);

  const openCourseOfferingUseCase = new OpenCourseOfferingUseCase({
    courseRepository,
    semesterReader,
    teacherDirectory,
    courseOfferingRepository,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const assignCourseOfferingTeacherUseCase = new AssignCourseOfferingTeacherUseCase({
    courseOfferingRepository,
    teacherDirectory,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const listMyCoursesUseCase = new ListMyCoursesUseCase({
    courseOfferingRepository,
    permissionChecker: deps.permissionChecker,
  });

  const listCourseOfferingsUseCase = new ListCourseOfferingsUseCase({
    courseOfferingRepository,
    semesterReader,
    permissionChecker: deps.permissionChecker,
  });

  const listAssignableTeachersUseCase = new ListAssignableTeachersUseCase({
    teacherDirectory,
    permissionChecker: deps.permissionChecker,
  });

  const controller = new CourseOfferingController({
    openCourseOfferingUseCase,
    assignCourseOfferingTeacherUseCase,
    listMyCoursesUseCase,
    listCourseOfferingsUseCase,
    listAssignableTeachersUseCase,
  });

  return {
    courseOfferingsRouter: createCourseOfferingsRouter({
      controller,
      authenticate: deps.authenticate,
      requirePermission: deps.requirePermission,
    }),
    myCoursesRouter: createMyCoursesRouter({
      controller,
      authenticate: deps.authenticate,
      requirePermission: deps.requirePermission,
    }),
  };
}

export function createImportEnrollmentUseCase(
  deps: AcademicModuleDependencies,
): ImportEnrollmentUseCase {
  const courseOfferingRepository = new PrismaCourseOfferingRepository(deps.dbProvider);
  const studentRepository = new PrismaStudentRepository(deps.dbProvider);
  const enrollmentRepository = new PrismaEnrollmentRepository(deps.dbProvider);
  const fileReader = new ExcelJsEnrollmentImportFileReader();

  return new ImportEnrollmentUseCase({
    courseOfferingRepository,
    studentRepository,
    enrollmentRepository,
    fileReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });
}

export function createChangeEnrollmentStatusUseCase(
  deps: AcademicModuleDependencies,
): ChangeEnrollmentStatusUseCase {
  const enrollmentRepository = new PrismaEnrollmentRepository(deps.dbProvider);

  return new ChangeEnrollmentStatusUseCase({
    enrollmentRepository,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });
}

export interface EnrollmentModuleRouters {
  readonly courseOfferingEnrollmentsRouter: Router;
  readonly enrollmentsRouter: Router;
}

export function createEnrollmentModule(deps?: AcademicModuleDependencies): EnrollmentModuleRouters {
  if (!deps) {
    return {
      courseOfferingEnrollmentsRouter: Router(),
      enrollmentsRouter: Router(),
    };
  }

  const courseOfferingRepository = new PrismaCourseOfferingRepository(deps.dbProvider);
  const studentRepository = new PrismaStudentRepository(deps.dbProvider);
  const enrollmentRepository = new PrismaEnrollmentRepository(deps.dbProvider);
  const listEnrollmentsUseCase = new ListEnrollmentsUseCase({
    courseOfferingRepository,
    enrollmentRepository,
    permissionChecker: deps.permissionChecker,
  });
  const registerEnrollmentUseCase = new RegisterEnrollmentUseCase({
    courseOfferingRepository,
    studentRepository,
    enrollmentRepository,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });
  const importEnrollmentUseCase = createImportEnrollmentUseCase(deps);
  const changeEnrollmentStatusUseCase = createChangeEnrollmentStatusUseCase(deps);
  const enrollmentTemplateBuilder = new ExcelJsEnrollmentImportTemplateBuilder();
  const downloadImportTemplateUseCase = new DownloadEnrollmentImportTemplateUseCase({
    templateBuilder: enrollmentTemplateBuilder,
    permissionChecker: deps.permissionChecker,
  });

  const controller = new EnrollmentController({
    listEnrollmentsUseCase,
    registerEnrollmentUseCase,
    importEnrollmentUseCase,
    downloadImportTemplateUseCase,
    changeEnrollmentStatusUseCase,
  });

  return {
    courseOfferingEnrollmentsRouter: createCourseOfferingEnrollmentsRouter({
      controller,
      authenticate: deps.authenticate,
      requirePermission: deps.requirePermission,
    }),
    enrollmentsRouter: createEnrollmentsRouter({
      controller,
      authenticate: deps.authenticate,
      requirePermission: deps.requirePermission,
    }),
  };
}

export * from './domain/entities/course-offering.js';
export * from './domain/entities/course.js';
export * from './domain/entities/enrollment.js';
export * from './domain/entities/student.js';
export * from './domain/entities/study-plan-status.js';
export * from './domain/entities/study-plan.js';
export * from './domain/policies/analyze-course-import.js';
export * from './domain/policies/analyze-enrollment-import.js';
export * from './domain/policies/course-code.js';
export * from './domain/policies/enrollment-status.js';
export * from './domain/policies/offering-group.js';
export * from './domain/policies/student-code.js';
export * from './domain/policies/study-plan-currency.js';
export * from './domain/errors/index.js';
export * from './domain/ports/index.js';
export * from './application/assign-course-offering-teacher.js';
export * from './application/assign-course-offering-teacher.types.js';
export * from './application/change-enrollment-status.js';
export * from './application/change-enrollment-status.types.js';
export * from './application/course-dto.js';
export * from './application/course-offering-dto.js';
export * from './application/download-course-import-template.js';
export * from './application/download-enrollment-import-template.js';
export * from './application/enrollment-dto.js';
export * from './application/import-courses.js';
export * from './application/import-courses.types.js';
export * from './application/import-enrollment.js';
export * from './application/import-enrollment.types.js';
export * from './application/list-enrollments.js';
export * from './application/list-enrollments.types.js';
export * from './application/list-assignable-teachers.js';
export * from './application/list-assignable-teachers.types.js';
export * from './application/list-course-offerings.js';
export * from './application/list-course-offerings.types.js';
export * from './application/list-courses.js';
export * from './application/list-courses.types.js';
export * from './application/list-my-courses.js';
export * from './application/list-my-courses.types.js';
export * from './application/open-course-offering.js';
export * from './application/open-course-offering.types.js';
export * from './application/register-course.js';
export * from './application/register-course.types.js';
export * from './application/register-enrollment.js';
export * from './application/register-enrollment.types.js';
export * from './application/study-plan-dto.js';
export * from './application/list-study-plans.js';
export * from './application/list-study-plans.types.js';
export * from './application/register-study-plan.js';
export * from './application/register-study-plan.types.js';
export * from './application/mark-study-plan-current.js';
export * from './application/mark-study-plan-current.types.js';
export * from './infrastructure/http/course-offering.controller.js';
export * from './infrastructure/http/course-offering.routes.js';
export * from './infrastructure/http/course.controller.js';
export * from './infrastructure/http/course.routes.js';
export * from './infrastructure/http/enrollment.controller.js';
export * from './infrastructure/http/enrollment.routes.js';
export * from './infrastructure/http/study-plan.controller.js';
export * from './infrastructure/http/study-plan.routes.js';
