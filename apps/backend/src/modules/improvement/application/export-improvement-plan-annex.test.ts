import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import {
  ImprovementAnnexCatalogUnavailableError,
  ImprovementPlanNotFoundError,
} from '../domain/errors/improvement-errors.js';
import type { ImprovementAnnexPdfGenerator } from '../domain/ports/improvement-annex-pdf-generator.js';
import type {
  ImprovementAnnexAction,
  ImprovementAnnexReader,
  ImprovementAnnexSource,
} from '../domain/ports/improvement-annex-reader.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import { ExportImprovementPlanAnnexUseCase } from './export-improvement-plan-annex.js';

function action(index: number): ImprovementAnnexAction {
  return {
    code: `AM-EPIS-0${index}/2027`,
    name: `Acción ${index}`,
    description: 'Descripción',
    attributeCodes: ['AG-C01'],
    objectiveCodes: ['OEP1'],
    deadline: new Date('2027-06-30T00:00:00.000Z'),
    resources: 'Recursos',
    goals: 'Metas',
    responsibleName: 'Responsable Ficticio',
    status: 'APPROVED',
    evidences: [],
    impact: null,
  };
}

function source(overrides: Partial<ImprovementAnnexSource> = {}): ImprovementAnnexSource {
  return {
    plan: { id: 'plan-1', year: 2027 },
    actions: [1, 2, 3, 4, 5].map(action),
    currentObjectives: [1, 2, 3, 4].map((order) => ({ code: `OEP${order}`, order })),
    catalogVersionNumber: 3,
    ...overrides,
  };
}

function setup() {
  const permissionChecker = mock<ImprovementPermissionChecker>();
  const annexReader = mock<ImprovementAnnexReader>();
  const pdfGenerator = mock<ImprovementAnnexPdfGenerator>();
  const useCase = new ExportImprovementPlanAnnexUseCase({
    permissionChecker,
    annexReader,
    pdfGenerator,
  });
  return { permissionChecker, annexReader, pdfGenerator, useCase };
}

const command = { planId: 'plan-1', actorId: 'user-1', ip: '127.0.0.1' };

describe('ExportImprovementPlanAnnexUseCase (HU-068)', () => {
  it('generates the annex 4 pdf for a plan with 5 actions and 4 current objectives', async () => {
    const { annexReader, pdfGenerator, permissionChecker, useCase } = setup();
    annexReader.read.mockResolvedValue(source());
    pdfGenerator.generate.mockResolvedValue({ pdf: Buffer.from('pdf'), fileName: 'fo-04.pdf' });

    const result = await useCase.execute(command);

    expect(result.fileName).toBe('fo-04.pdf');
    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith(
      expect.objectContaining({ permission: 'documento.descargar', scope: 'GLOBAL' }),
    );
    const input = pdfGenerator.generate.mock.calls[0]![0];
    expect(input.data.collections['actions']).toHaveLength(5);
    expect(input.data.collections['objectives']).toHaveLength(4);
    expect(input.subject).toEqual({
      entity: 'ImprovementPlan',
      entityId: 'plan-1',
      metadata: { year: 2027, actions: 5, catalogVersion: 3 },
    });
    expect(input.fileLabel).toBe('plan-mejora-2027');
  });

  it('does not read nor render anything when the permission is denied', async () => {
    const { annexReader, pdfGenerator, permissionChecker, useCase } = setup();
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(ForbiddenError);
    expect(annexReader.read).not.toHaveBeenCalled();
    expect(pdfGenerator.generate).not.toHaveBeenCalled();
  });

  it('fails with not found when the plan does not exist', async () => {
    const { annexReader, pdfGenerator, useCase } = setup();
    annexReader.read.mockResolvedValue(null);

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(ImprovementPlanNotFoundError);
    expect(pdfGenerator.generate).not.toHaveBeenCalled();
  });

  it('fails with a typed conflict when there is no current catalog version', async () => {
    const { annexReader, pdfGenerator, useCase } = setup();
    annexReader.read.mockResolvedValue(
      source({ currentObjectives: [], catalogVersionNumber: null }),
    );

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(
      ImprovementAnnexCatalogUnavailableError,
    );
    expect(pdfGenerator.generate).not.toHaveBeenCalled();
  });

  it('propagates the generator error without retrying', async () => {
    const { annexReader, pdfGenerator, useCase } = setup();
    annexReader.read.mockResolvedValue(source());
    pdfGenerator.generate.mockRejectedValue(new Error('descarga en curso'));

    await expect(useCase.execute(command)).rejects.toThrow('descarga en curso');
    expect(pdfGenerator.generate).toHaveBeenCalledTimes(1);
  });
});
