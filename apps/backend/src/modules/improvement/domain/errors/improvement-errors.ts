import { statusLabelEs } from '@sigoa/shared';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../../shared/errors/app-error.js';

export class InvalidImprovementActionError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}

export class ImprovementSourceNotFoundError extends NotFoundError {
  constructor() {
    super('No se encontró el resultado o el acta de origen de la acción de mejora.');
  }
}

export class ImprovementAttributeNotFoundError extends NotFoundError {
  constructor() {
    super(
      'Alguno de los Atributos del Graduado indicados no existe o no pertenece al programa de la acción.',
    );
  }
}

export class ImprovementObjectiveNotFoundError extends NotFoundError {
  constructor() {
    super(
      'Alguno de los Objetivos Educacionales indicados no existe o no pertenece al programa de la acción.',
    );
  }
}

export class ImprovementResponsibleNotFoundError extends NotFoundError {
  constructor() {
    super('El responsable indicado no es miembro del Comité de Calidad vigente del programa.');
  }
}

export class ImprovementProgramNotFoundError extends ConflictError {
  constructor() {
    super('No se pudo determinar el programa de la acción de mejora.');
  }
}

export class InvalidImprovementPlanError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}

export class ImprovementPlanNotFoundError extends NotFoundError {
  constructor() {
    super('No se encontró el plan de mejora.');
  }
}

export class ImprovementPlanAlreadyExistsError extends ConflictError {
  constructor(year?: number) {
    super(
      year !== undefined
        ? `Ya existe un plan de mejora para el año ${year}.`
        : 'Ya existe un plan de mejora para el programa y año indicados.',
    );
  }
}

export class ImprovementPlanActionsUnavailableError extends ConflictError {
  constructor(
    reason = 'Una o más acciones de mejora no existen, no están Identificadas, pertenecen a otro programa o ya forman parte de un plan.',
  ) {
    super(reason);
  }
}

export class InvalidImprovementPlanTransitionError extends ConflictError {
  constructor(from: string, to: string) {
    const toLabel = statusLabelEs(to);
    super(
      from === to
        ? `No se puede cambiar el estado del plan de mejora porque ya está ${toLabel}.`
        : `No se puede cambiar el estado del plan de mejora de ${statusLabelEs(from)} a ${toLabel}.`,
    );
  }
}

export class ImprovementPlanNotClosableError extends ConflictError {
  constructor(pendingCount: number) {
    super(
      pendingCount === 0
        ? 'No se puede cerrar un plan de mejora sin acciones. Evalúa el impacto de cada acción antes de cerrar el plan.'
        : pendingCount === 1
          ? 'Falta 1 acción por evaluar. Evalúa el impacto de cada acción antes de cerrar el plan.'
          : `Faltan ${pendingCount} acciones por evaluar. Evalúa el impacto de cada acción antes de cerrar el plan.`,
    );
  }
}

export class ImprovementPlanResolutionNotEligibleError extends ConflictError {
  constructor(
    reason = 'La resolución indicada debe ser de tipo Plan de mejora, estar Registrada y no estar vinculada a otro plan.',
  ) {
    super(reason);
  }
}

export class ImprovementActionNotFoundError extends NotFoundError {
  constructor() {
    super('No se encontró la acción de mejora.');
  }
}

export class InvalidImprovementActionTransitionError extends ConflictError {
  constructor(from: string, to: string) {
    const toLabel = statusLabelEs(to);
    super(
      from === to
        ? `No se puede cambiar el estado de la acción de mejora porque ya está ${toLabel}.`
        : `No se puede cambiar el estado de la acción de mejora de ${statusLabelEs(from)} a ${toLabel}.`,
    );
  }
}

export class ImprovementActionAlreadyStartedError extends ConflictError {
  constructor() {
    super('La acción de mejora ya fue iniciada.');
  }
}

export class ImprovementActionNotInProgressError extends ConflictError {
  constructor() {
    super('Solo se puede registrar seguimiento en una acción de mejora En ejecución.');
  }
}

export class InvalidActionFollowUpError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}

export class ImprovementActionNotImplementedError extends ConflictError {
  constructor() {
    super('Solo se puede evaluar el impacto de una acción de mejora Implementada.');
  }
}

export class ActionReportAlreadyRegisteredError extends ConflictError {
  constructor() {
    super('La acción de mejora ya tiene un informe registrado.');
  }
}

export class ActionImpactAlreadyEvaluatedError extends ConflictError {
  constructor() {
    super('La acción de mejora ya tiene una evaluación del impacto registrada.');
  }
}

export class InvalidActionReportError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}

export class InvalidActionImpactEvaluationError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}

export class ImprovementAnnexCatalogUnavailableError extends ConflictError {
  constructor() {
    super('No hay una versión vigente del catálogo para generar el Anexo 4.');
  }
}

export class ImprovementAnnexTemplateNotPublishedError extends ConflictError {
  constructor() {
    super('La plantilla del Anexo 4 no tiene una versión publicada.');
  }
}
