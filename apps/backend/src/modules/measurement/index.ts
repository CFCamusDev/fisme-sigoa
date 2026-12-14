import { randomUUID } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import type { AuditLogger } from '../../shared/audit/audit-logger.js';
import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import type { UnitOfWork } from '../../shared/unit-of-work/unit-of-work.js';
import { ApproveInstrumentUseCase } from './application/approve-instrument.js';
import { GetCourseMeasurementUseCase } from './application/get-course-measurement.js';
import { InitiateMeasurementUseCase } from './application/initiate-measurement.js';
import { ListMeasurementsPendingReviewUseCase } from './application/list-measurements-pending-review.js';
import { MarkNotEvaluatedUseCase } from './application/mark-not-evaluated.js';
import { RegisterScoresUseCase } from './application/register-scores.js';
import { ReturnMeasurementUseCase } from './application/return-measurement.js';
import { ReviewMeasurementUseCase } from './application/review-measurement.js';
import { SubmitMeasurementUseCase } from './application/submit-measurement.js';
import { ApprovePlanAssessmentUseCase } from './application/approve-plan-assessment.js';
import { CopyInstrumentUseCase } from './application/copy-instrument.js';
import { CreateInstrumentUseCase } from './application/create-instrument.js';
import { DefineIndicatorsUseCase } from './application/define-indicators.js';
import { GetIndicatorMappingUseCase } from './application/get-indicator-mapping.js';
import { GetInstrumentUseCase } from './application/get-instrument.js';
import { ListInstrumentsUseCase } from './application/list-instruments.js';
import { ListPendingInstrumentsUseCase } from './application/list-pending-instruments.js';
import { ObserveInstrumentUseCase } from './application/observe-instrument.js';
import { SaveInstrumentCriteriaUseCase } from './application/save-instrument-criteria.js';
import { SubmitInstrumentUseCase } from './application/submit-instrument.js';
import { ExportAlignmentMatrixPdfUseCase } from './application/export-alignment-matrix-pdf.js';
import { GetAlignmentMatrixUseCase } from './application/get-alignment-matrix.js';
import { GetPlanAssessmentUseCase } from './application/get-plan-assessment.js';
import { MarkAlignmentCellsUseCase } from './application/mark-alignment-cells.js';
import { OpenAlignmentMatrixUseCase } from './application/open-alignment-matrix.js';
import { OpenPlanAssessmentUseCase } from './application/open-plan-assessment.js';
import { SavePlanAssessmentItemsUseCase } from './application/save-plan-assessment-items.js';
import { UpdateAlignmentMarkScaleUseCase } from './application/update-alignment-mark-scale.js';
import type { AlignmentMatrixPdfGenerator } from './domain/ports/alignment-matrix-pdf-generator.js';
import type { Annex11PdfGenerator } from './domain/ports/annex-11-pdf-generator.js';
import type { AlignmentPermissionChecker } from './domain/ports/alignment-permission-checker.js';
import type { InstrumentPermissionChecker } from './domain/ports/instrument-permission-checker.js';
import type { MeasurementPermissionChecker } from './domain/ports/measurement-permission-checker.js';
import type { MeasurementParametersReader } from './domain/ports/measurement-parameters-reader.js';
import type { MeasurementThresholdReader } from './domain/ports/measurement-threshold-reader.js';
import type { PlanAssessmentDefaultsReader } from './domain/ports/plan-assessment-defaults-reader.js';
import type { PlanAssessmentPermissionChecker } from './domain/ports/plan-assessment-permission-checker.js';
import { AlignmentMatrixController } from './infrastructure/http/alignment-matrix.controller.js';
import {
  createAlignmentMatrixRouter,
  type MeasurementRoutePermissionScope,
} from './infrastructure/http/alignment-matrix.routes.js';
import { PlanAssessmentController } from './infrastructure/http/plan-assessment.controller.js';
import { createPlanAssessmentRouter } from './infrastructure/http/plan-assessment.routes.js';
import { InstrumentController } from './infrastructure/http/instrument.controller.js';
import { createInstrumentRouter } from './infrastructure/http/instrument.routes.js';
import { CourseMeasurementController } from './infrastructure/http/course-measurement.controller.js';
import {
  createCourseOfferingMeasurementRouter,
  createMeasurementRecordRouter,
} from './infrastructure/http/course-measurement.routes.js';
import { PrismaIndicatorCriterionRepository } from './infrastructure/prisma/prisma-indicator-criterion-repository.js';
import { PrismaIndicatorRepository } from './infrastructure/prisma/prisma-indicator-repository.js';
import { PrismaInstrumentAttributeReader } from './infrastructure/prisma/prisma-instrument-attribute-reader.js';
import { PrismaInstrumentCourseReader } from './infrastructure/prisma/prisma-instrument-course-reader.js';
import { PrismaInstrumentCriterionRepository } from './infrastructure/prisma/prisma-instrument-criterion-repository.js';
import { PrismaInstrumentObservationRepository } from './infrastructure/prisma/prisma-instrument-observation-repository.js';
import { PrismaCriterionLevelRepository } from './infrastructure/prisma/prisma-criterion-level-repository.js';
import { PrismaCourseMeasurementRepository } from './infrastructure/prisma/prisma-course-measurement-repository.js';
import { PrismaInstrumentRepository } from './infrastructure/prisma/prisma-instrument-repository.js';
import { PrismaMeasurementRosterReader } from './infrastructure/prisma/prisma-measurement-roster-reader.js';
import { PrismaStudentRecordRepository } from './infrastructure/prisma/prisma-student-record-repository.js';
import { ExportAnnex11PdfUseCase } from './application/export-annex-11-pdf.js';
import { Annex11ResultsGenerator } from './application/annex-11-results-generator.js';
import { GenerateAnnex11UseCase } from './application/generate-annex-11.js';
import { PrismaAnnex11SourceReader } from './infrastructure/prisma/prisma-annex-11-source-reader.js';
import { PrismaIndicatorResultRepository } from './infrastructure/prisma/prisma-indicator-result-repository.js';
import { PrismaCriterionScoreRepository } from './infrastructure/prisma/prisma-criterion-score-repository.js';
import { PrismaAlignmentMarkRepository } from './infrastructure/prisma/prisma-alignment-mark-repository.js';
import { PrismaAlignmentMatrixRepository } from './infrastructure/prisma/prisma-alignment-matrix-repository.js';
import { PrismaAlignmentSourceReader } from './infrastructure/prisma/prisma-alignment-source-reader.js';
import { PrismaPlanAssessmentItemRepository } from './infrastructure/prisma/prisma-plan-assessment-item-repository.js';
import { PrismaPlanAssessmentRepository } from './infrastructure/prisma/prisma-plan-assessment-repository.js';
import { PrismaPlanAssessmentSourceReader } from './infrastructure/prisma/prisma-plan-assessment-source-reader.js';

export { PrismaCourseOfferingOwnershipResolver } from './infrastructure/prisma/prisma-course-offering-ownership-resolver.js';

export interface MeasurementModuleDependencies {
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly dbProvider: DbProvider;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (
    permission: string,
    scope?: MeasurementRoutePermissionScope,
  ) => RequestHandler;
  readonly permissionChecker: AlignmentPermissionChecker;
  readonly pdfGenerator: AlignmentMatrixPdfGenerator;
}

export function createMeasurementModule(deps?: MeasurementModuleDependencies): Router {
  if (!deps) {
    return Router();
  }

  const matrixRepository = new PrismaAlignmentMatrixRepository(deps.dbProvider);
  const markRepository = new PrismaAlignmentMarkRepository(deps.dbProvider);
  const sourceReader = new PrismaAlignmentSourceReader(deps.dbProvider);

  const getAlignmentMatrixUseCase = new GetAlignmentMatrixUseCase({
    matrixRepository,
    markRepository,
    sourceReader,
    permissionChecker: deps.permissionChecker,
  });

  const markAlignmentCellsUseCase = new MarkAlignmentCellsUseCase({
    matrixRepository,
    markRepository,
    sourceReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const openAlignmentMatrixUseCase = new OpenAlignmentMatrixUseCase({
    matrixRepository,
    markRepository,
    sourceReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const updateAlignmentMarkScaleUseCase = new UpdateAlignmentMarkScaleUseCase({
    matrixRepository,
    markRepository,
    sourceReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const exportAlignmentMatrixPdfUseCase = new ExportAlignmentMatrixPdfUseCase({
    matrixRepository,
    markRepository,
    sourceReader,
    permissionChecker: deps.permissionChecker,
    pdfGenerator: deps.pdfGenerator,
  });

  const controller = new AlignmentMatrixController({
    getAlignmentMatrixUseCase,
    markAlignmentCellsUseCase,
    openAlignmentMatrixUseCase,
    updateAlignmentMarkScaleUseCase,
    exportAlignmentMatrixPdfUseCase,
  });

  return createAlignmentMatrixRouter({
    controller,
    authenticate: deps.authenticate,
    requirePermission: deps.requirePermission,
  });
}

export interface PlanAssessmentModuleDependencies {
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly dbProvider: DbProvider;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (
    permission: string,
    scope?: MeasurementRoutePermissionScope,
  ) => RequestHandler;
  readonly permissionChecker: PlanAssessmentPermissionChecker;
  readonly defaultsReader: PlanAssessmentDefaultsReader;
}

export function createPlanAssessmentModule(deps?: PlanAssessmentModuleDependencies): Router {
  if (!deps) {
    return Router();
  }

  const planRepository = new PrismaPlanAssessmentRepository(deps.dbProvider);
  const itemRepository = new PrismaPlanAssessmentItemRepository(deps.dbProvider);
  const sourceReader = new PrismaPlanAssessmentSourceReader(deps.dbProvider);

  const getPlanAssessmentUseCase = new GetPlanAssessmentUseCase({
    planRepository,
    itemRepository,
    sourceReader,
    defaultsReader: deps.defaultsReader,
    permissionChecker: deps.permissionChecker,
  });

  const openPlanAssessmentUseCase = new OpenPlanAssessmentUseCase({
    planRepository,
    itemRepository,
    sourceReader,
    defaultsReader: deps.defaultsReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const savePlanAssessmentItemsUseCase = new SavePlanAssessmentItemsUseCase({
    planRepository,
    itemRepository,
    sourceReader,
    defaultsReader: deps.defaultsReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const approvePlanAssessmentUseCase = new ApprovePlanAssessmentUseCase({
    planRepository,
    itemRepository,
    sourceReader,
    defaultsReader: deps.defaultsReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const controller = new PlanAssessmentController({
    getPlanAssessmentUseCase,
    openPlanAssessmentUseCase,
    savePlanAssessmentItemsUseCase,
    approvePlanAssessmentUseCase,
  });

  return createPlanAssessmentRouter({
    controller,
    authenticate: deps.authenticate,
    requirePermission: deps.requirePermission,
  });
}

export interface InstrumentModuleDependencies {
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly dbProvider: DbProvider;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (
    permission: string,
    scope?: MeasurementRoutePermissionScope,
  ) => RequestHandler;
  readonly permissionChecker: InstrumentPermissionChecker;
}

export function createInstrumentModule(deps?: InstrumentModuleDependencies): Router {
  if (!deps) {
    return Router();
  }

  const instrumentRepository = new PrismaInstrumentRepository(deps.dbProvider);
  const criterionRepository = new PrismaInstrumentCriterionRepository(deps.dbProvider);
  const levelRepository = new PrismaCriterionLevelRepository(deps.dbProvider);
  const observationRepository = new PrismaInstrumentObservationRepository(deps.dbProvider);
  const indicatorRepository = new PrismaIndicatorRepository(deps.dbProvider);
  const indicatorCriterionRepository = new PrismaIndicatorCriterionRepository(deps.dbProvider);
  const attributeReader = new PrismaInstrumentAttributeReader(deps.dbProvider);
  const courseReader = new PrismaInstrumentCourseReader(deps.dbProvider);
  const courseMeasurementRepository = new PrismaCourseMeasurementRepository(deps.dbProvider);

  const createInstrumentUseCase = new CreateInstrumentUseCase({
    instrumentRepository,
    courseReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const saveInstrumentCriteriaUseCase = new SaveInstrumentCriteriaUseCase({
    instrumentRepository,
    criterionRepository,
    levelRepository,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    generateId: randomUUID,
  });

  const defineIndicatorsUseCase = new DefineIndicatorsUseCase({
    instrumentRepository,
    criterionRepository,
    levelRepository,
    indicatorRepository,
    indicatorCriterionRepository,
    attributeReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    generateId: randomUUID,
  });

  const copyInstrumentUseCase = new CopyInstrumentUseCase({
    instrumentRepository,
    criterionRepository,
    levelRepository,
    courseReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    generateId: randomUUID,
  });

  const getInstrumentUseCase = new GetInstrumentUseCase({
    instrumentRepository,
    criterionRepository,
    levelRepository,
    observationRepository,
    permissionChecker: deps.permissionChecker,
  });

  const getIndicatorMappingUseCase = new GetIndicatorMappingUseCase({
    instrumentRepository,
    criterionRepository,
    levelRepository,
    indicatorRepository,
    indicatorCriterionRepository,
    attributeReader,
    permissionChecker: deps.permissionChecker,
  });

  const listInstrumentsUseCase = new ListInstrumentsUseCase({
    instrumentRepository,
    courseReader,
    permissionChecker: deps.permissionChecker,
  });

  const listPendingInstrumentsUseCase = new ListPendingInstrumentsUseCase({
    instrumentRepository,
    permissionChecker: deps.permissionChecker,
  });

  const submitInstrumentUseCase = new SubmitInstrumentUseCase({
    instrumentRepository,
    criterionRepository,
    levelRepository,
    indicatorRepository,
    indicatorCriterionRepository,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const observeInstrumentUseCase = new ObserveInstrumentUseCase({
    instrumentRepository,
    observationRepository,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const approveInstrumentUseCase = new ApproveInstrumentUseCase({
    instrumentRepository,
    courseMeasurementRepository,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const controller = new InstrumentController({
    createInstrumentUseCase,
    saveInstrumentCriteriaUseCase,
    defineIndicatorsUseCase,
    getIndicatorMappingUseCase,
    copyInstrumentUseCase,
    getInstrumentUseCase,
    listInstrumentsUseCase,
    listPendingInstrumentsUseCase,
    submitInstrumentUseCase,
    observeInstrumentUseCase,
    approveInstrumentUseCase,
  });

  return createInstrumentRouter({
    controller,
    authenticate: deps.authenticate,
    requirePermission: deps.requirePermission,
  });
}

export interface CourseMeasurementModuleDependencies {
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly dbProvider: DbProvider;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (
    permission: string,
    scope?: MeasurementRoutePermissionScope,
  ) => RequestHandler;
  readonly permissionChecker: MeasurementPermissionChecker;
  readonly thresholdReader: MeasurementThresholdReader;
  readonly parametersReader: MeasurementParametersReader;
  readonly annex11PdfGenerator: Annex11PdfGenerator;
}

export interface CourseMeasurementModuleRouters {
  readonly courseOfferingMeasurements: Router;
  readonly measurementRecords: Router;
}

export function createCourseMeasurementModule(
  deps?: CourseMeasurementModuleDependencies,
): CourseMeasurementModuleRouters {
  if (!deps) {
    return {
      courseOfferingMeasurements: Router(),
      measurementRecords: Router(),
    };
  }

  const courseReader = new PrismaInstrumentCourseReader(deps.dbProvider);
  const instrumentRepository = new PrismaInstrumentRepository(deps.dbProvider);
  const criterionRepository = new PrismaInstrumentCriterionRepository(deps.dbProvider);
  const levelRepository = new PrismaCriterionLevelRepository(deps.dbProvider);
  const indicatorRepository = new PrismaIndicatorRepository(deps.dbProvider);
  const indicatorCriterionRepository = new PrismaIndicatorCriterionRepository(deps.dbProvider);
  const rosterReader = new PrismaMeasurementRosterReader(deps.dbProvider);
  const courseMeasurementRepository = new PrismaCourseMeasurementRepository(deps.dbProvider);
  const studentRecordRepository = new PrismaStudentRecordRepository(deps.dbProvider);
  const criterionScoreRepository = new PrismaCriterionScoreRepository(deps.dbProvider);

  const initiateMeasurementUseCase = new InitiateMeasurementUseCase({
    permissionChecker: deps.permissionChecker,
    courseReader,
    instrumentRepository,
    criterionRepository,
    levelRepository,
    indicatorRepository,
    indicatorCriterionRepository,
    rosterReader,
    courseMeasurementRepository,
    studentRecordRepository,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const registerScoresUseCase = new RegisterScoresUseCase({
    permissionChecker: deps.permissionChecker,
    courseMeasurementRepository,
    studentRecordRepository,
    criterionScoreRepository,
    courseReader,
    criterionRepository,
    levelRepository,
    indicatorRepository,
    indicatorCriterionRepository,
    rosterReader,
    thresholdReader: deps.thresholdReader,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const markNotEvaluatedUseCase = new MarkNotEvaluatedUseCase({
    permissionChecker: deps.permissionChecker,
    courseMeasurementRepository,
    studentRecordRepository,
    criterionScoreRepository,
    courseReader,
    thresholdReader: deps.thresholdReader,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const getCourseMeasurementUseCase = new GetCourseMeasurementUseCase({
    permissionChecker: deps.permissionChecker,
    courseReader,
    instrumentRepository,
    courseMeasurementRepository,
    studentRecordRepository,
    criterionScoreRepository,
    criterionRepository,
    levelRepository,
    indicatorRepository,
    indicatorCriterionRepository,
    rosterReader,
    thresholdReader: deps.thresholdReader,
  });

  const submitMeasurementUseCase = new SubmitMeasurementUseCase({
    permissionChecker: deps.permissionChecker,
    courseMeasurementRepository,
    studentRecordRepository,
    criterionScoreRepository,
    rosterReader,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const returnMeasurementUseCase = new ReturnMeasurementUseCase({
    permissionChecker: deps.permissionChecker,
    courseMeasurementRepository,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const annex11ResultsGenerator = new Annex11ResultsGenerator({
    courseReader,
    instrumentRepository,
    studentRecordRepository,
    criterionScoreRepository,
    criterionRepository,
    levelRepository,
    indicatorRepository,
    indicatorCriterionRepository,
    indicatorResultRepository: new PrismaIndicatorResultRepository(deps.dbProvider),
    rosterReader,
    sourceReader: new PrismaAnnex11SourceReader(deps.dbProvider),
    auditLogger: deps.auditLogger,
  });

  const reviewMeasurementUseCase = new ReviewMeasurementUseCase({
    permissionChecker: deps.permissionChecker,
    courseMeasurementRepository,
    courseReader,
    parametersReader: deps.parametersReader,
    annexGenerator: annex11ResultsGenerator,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const listMeasurementsPendingReviewUseCase = new ListMeasurementsPendingReviewUseCase({
    permissionChecker: deps.permissionChecker,
    courseMeasurementRepository,
  });

  const generateAnnex11UseCase = new GenerateAnnex11UseCase({
    permissionChecker: deps.permissionChecker,
    courseMeasurementRepository,
    courseReader,
    instrumentRepository,
    studentRecordRepository,
    criterionScoreRepository,
    criterionRepository,
    levelRepository,
    indicatorRepository,
    indicatorCriterionRepository,
    indicatorResultRepository: new PrismaIndicatorResultRepository(deps.dbProvider),
    rosterReader,
    sourceReader: new PrismaAnnex11SourceReader(deps.dbProvider),
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const exportAnnex11PdfUseCase = new ExportAnnex11PdfUseCase({
    permissionChecker: deps.permissionChecker,
    courseMeasurementRepository,
    generateAnnex11: generateAnnex11UseCase,
    pdfGenerator: deps.annex11PdfGenerator,
  });

  const controller = new CourseMeasurementController({
    initiateMeasurementUseCase,
    getCourseMeasurementUseCase,
    registerScoresUseCase,
    markNotEvaluatedUseCase,
    submitMeasurementUseCase,
    returnMeasurementUseCase,
    reviewMeasurementUseCase,
    listMeasurementsPendingReviewUseCase,
    generateAnnex11UseCase,
    exportAnnex11PdfUseCase,
  });

  const routerDeps = {
    controller,
    authenticate: deps.authenticate,
    requirePermission: deps.requirePermission,
  };

  return {
    courseOfferingMeasurements: createCourseOfferingMeasurementRouter(routerDeps),
    measurementRecords: createMeasurementRecordRouter(routerDeps),
  };
}

export * from './domain/errors/index.js';
export * from './domain/ports/index.js';
export * from './domain/value-objects/alignment-mark-scale.js';
