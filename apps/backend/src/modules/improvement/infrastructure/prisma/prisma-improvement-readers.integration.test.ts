import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createImprovementActionFixture,
  createImprovementScenario,
  createScenarioMinutes,
} from '../../../../test/factories/improvement-actions.js';
import { PrismaImprovementActionLabelReader } from './prisma-improvement-action-label-reader.js';
import { PrismaImprovementActionRepository } from './prisma-improvement-action-repository.js';
import { PrismaImprovementReferenceReader } from './prisma-improvement-reference-reader.js';
import { PrismaImprovementSourceReader } from './prisma-improvement-source-reader.js';

describe('Improvement readers Integration (PostgreSQL real, T-064-15)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const sourceReader = new PrismaImprovementSourceReader(unitOfWork);
  const referenceReader = new PrismaImprovementReferenceReader(unitOfWork);
  const labelReader = new PrismaImprovementActionLabelReader(unitOfWork);
  const actionRepository = new PrismaImprovementActionRepository(unitOfWork);

  it('finds the program of a result and of minutes, and nothing for unknown origins', async () => {
    const scenario = await createImprovementScenario(prisma);
    const minutesId = await createScenarioMinutes(prisma, scenario);
    const expected = { programId: scenario.programId, programCode: scenario.programCode };

    expect(
      await sourceReader.findProgram({
        type: 'ATTRIBUTE_RESULT',
        attributeResultId: scenario.attributeResultId,
      }),
    ).toEqual(expected);
    expect(await sourceReader.findProgram({ type: 'MINUTES', minutesId })).toEqual(expected);
    expect(await sourceReader.findProgram({ type: 'MINUTES', minutesId: 'missing' })).toBeNull();
    expect(
      await sourceReader.findProgram({ type: 'ATTRIBUTE_RESULT', attributeResultId: 'missing' }),
    ).toBeNull();
  }, 5_000);

  it('returns only the attributes and objectives of the program', async () => {
    const scenario = await createImprovementScenario(prisma);
    const other = await createImprovementScenario(prisma);
    const [attribute] = scenario.attributeIds;
    const [foreignAttribute] = other.attributeIds;
    const [objective] = scenario.objectiveIds;
    const [foreignObjective] = other.objectiveIds;

    expect(
      await referenceReader.findAttributeIds(scenario.programId, [
        attribute as string,
        foreignAttribute as string,
        'missing',
      ]),
    ).toEqual([attribute]);
    expect(
      await referenceReader.findObjectiveIds(scenario.programId, [
        objective as string,
        foreignObjective as string,
      ]),
    ).toEqual([objective]);
  }, 5_000);

  it('accepts the responsible only inside the committee period of the same program', async () => {
    const scenario = await createImprovementScenario(prisma);
    const other = await createImprovementScenario(prisma);
    const inForce = new Date('2027-03-10T00:00:00.000Z');

    expect(
      await referenceReader.isResponsibleInForce(scenario.programId, scenario.memberId, inForce),
    ).toBe(true);
    expect(
      await referenceReader.isResponsibleInForce(
        scenario.programId,
        scenario.memberId,
        new Date('2100-01-01T00:00:00.000Z'),
      ),
    ).toBe(false);
    expect(
      await referenceReader.isResponsibleInForce(scenario.programId, other.memberId, inForce),
    ).toBe(false);
  }, 5_000);

  it('reads labels with incomplete data', async () => {
    const scenario = await createImprovementScenario(prisma);
    const minutesId = await createScenarioMinutes(prisma, scenario);
    const actionId = await createImprovementActionFixture(
      prisma,
      scenario,
      1,
      { source: { type: 'MINUTES', minutesId } },
      { status: 'IDENTIFIED' },
    );
    const action = await actionRepository.findById(actionId);
    expect(action).not.toBeNull();

    const labels = await labelReader.resolve(action!.toProps());

    expect(labels.responsible.id).toBe(scenario.memberId);
    expect(labels.responsible.fullName.length).toBeGreaterThan(0);
    expect(labels.objectives.length).toBeGreaterThan(0);
    expect(labels.attributes.length).toBeGreaterThan(0);
    expect(labels.source).toEqual({
      type: 'MINUTES',
      attributeResult: null,
      minutes: expect.objectContaining({
        id: minutesId,
        sessionId: expect.any(String),
        number: expect.any(String),
        status: expect.any(String),
      }),
    });
  }, 5_000);
});
