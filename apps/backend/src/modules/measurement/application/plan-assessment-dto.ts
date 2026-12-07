import type { PlanAssessment, PlanAssessmentStatus } from '../domain/entities/plan-assessment.js';
import type {
  MeasurementType,
  PlanAssessmentItem,
  PlanAssessmentItemCourse,
} from '../domain/entities/plan-assessment-item.js';
import type {
  PlanAssessmentAlignedCourseInfo,
  PlanAssessmentAttributeInfo,
  PlanAssessmentExecutionInfo,
} from '../domain/ports/plan-assessment-source-reader.js';
import {
  sumWeights,
  type PlanAssessmentDefaults,
} from '../domain/value-objects/plan-assessment-weights.js';

export interface PlanAssessmentViewDto {
  readonly execution: {
    readonly id: string;
    readonly name: string;
    readonly status: string;
  };
  readonly semester: {
    readonly id: string;
    readonly code: string;
  };
  readonly catalogVersion: {
    readonly id: string;
    readonly number: number;
  };
  readonly plan: {
    readonly id: string;
    readonly status: PlanAssessmentStatus;
    readonly approvedAt: string | null;
    readonly approvedBy: string | null;
  } | null;
  readonly defaults: PlanAssessmentDefaults;
  readonly attributes: readonly {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly order: number;
    readonly weightSum: number;
  }[];
  readonly items: readonly {
    readonly attributeId: string;
    readonly measurementType: MeasurementType;
    readonly focus: string;
    readonly weight: number;
    readonly method: string;
    readonly courses: readonly PlanAssessmentItemCourse[];
    readonly evidence: string;
    readonly responsible: string;
    readonly frequency: string;
    readonly target: number;
  }[];
  readonly alignedCourses: readonly PlanAssessmentAlignedCourseInfo[];
}

export interface BuildPlanAssessmentViewDtoInput {
  readonly execution: PlanAssessmentExecutionInfo;
  readonly semester: { readonly id: string; readonly code: string };
  readonly plan: PlanAssessment | null;
  readonly defaults: PlanAssessmentDefaults;
  readonly attributes: readonly PlanAssessmentAttributeInfo[];
  readonly items: readonly PlanAssessmentItem[];
  readonly alignedCourses: readonly PlanAssessmentAlignedCourseInfo[];
}

export function buildPlanAssessmentViewDto(
  input: BuildPlanAssessmentViewDtoInput,
): PlanAssessmentViewDto {
  const { execution, semester, plan, defaults, attributes, items, alignedCourses } = input;

  const itemsByAttribute = new Map<string, PlanAssessmentItem[]>();
  for (const item of items) {
    const list = itemsByAttribute.get(item.attributeId) ?? [];
    list.push(item);
    itemsByAttribute.set(item.attributeId, list);
  }

  return {
    execution: {
      id: execution.id,
      name: execution.name,
      status: execution.status,
    },
    semester: {
      id: semester.id,
      code: semester.code,
    },
    catalogVersion: {
      id: execution.catalogVersion.id,
      number: execution.catalogVersion.number,
    },
    plan: plan
      ? {
          id: plan.id,
          status: plan.status,
          approvedAt: plan.approvedAt ? plan.approvedAt.toISOString() : null,
          approvedBy: plan.approvedBy,
        }
      : null,
    defaults,
    attributes: attributes.map((attribute) => ({
      id: attribute.id,
      code: attribute.code,
      name: attribute.name,
      order: attribute.order,
      weightSum: sumWeights(itemsByAttribute.get(attribute.id) ?? []),
    })),
    items: items.map((item) => ({
      attributeId: item.attributeId,
      measurementType: item.measurementType,
      focus: item.focus,
      weight: item.weight,
      method: item.method,
      courses: item.courses.map((course) => ({
        id: course.id,
        code: course.code,
        name: course.name,
      })),
      evidence: item.evidence,
      responsible: item.responsible,
      frequency: item.frequency,
      target: item.target,
    })),
    alignedCourses,
  };
}
