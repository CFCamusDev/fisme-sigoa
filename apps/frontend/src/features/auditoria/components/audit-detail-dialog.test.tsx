import { render, screen, within } from '@testing-library/react';
import type { AuditLogItemDto } from '@sigoa/shared';
import { describe, expect, it, vi } from 'vitest';
import { AuditDetailDialog } from './audit-detail-dialog';

function makeItem(overrides: Partial<AuditLogItemDto> = {}): AuditLogItemDto {
  return {
    id: 'log-1',
    sequence: '12',
    occurredAt: '2027-04-10T15:00:00.000Z',
    actor: 'usr-1',
    actorName: 'Elena Quispe Huamán',
    ip: '203.0.113.10',
    requestId: 'req-1',
    action: 'STATE_CHANGE',
    entity: 'ImprovementAction',
    entityId: 'act-1',
    entityLabel: 'AM-EPIS-01/2027',
    before: { status: 'APPROVED', name: 'Mismo' },
    after: { status: 'IN_PROGRESS', name: 'Mismo' },
    previousHash: 'p'.repeat(64),
    hash: 'h'.repeat(64),
    ...overrides,
  };
}

describe('AuditDetailDialog (HU-096, T-096-18)', () => {
  it('shows a field-by-field change table with Spanish labels', () => {
    render(<AuditDetailDialog item={makeItem()} onClose={vi.fn()} />);

    const table = screen.getByRole('table');
    expect(within(table).getByText('Estado')).toBeInTheDocument();
    expect(within(table).getByText('Aprobada')).toBeInTheDocument();
    expect(within(table).getByText('En ejecución')).toBeInTheDocument();
    expect(within(table).queryByText('Nombre')).not.toBeInTheDocument();
  });

  it('hides the raw JSON inside a collapsed technical section', () => {
    render(<AuditDetailDialog item={makeItem()} onClose={vi.fn()} />);

    const summary = screen.getByText('Datos técnicos');
    const details = summary.closest('details');
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute('open');
    expect(details).toHaveTextContent('act-1');
    expect(details).toHaveTextContent('"status": "APPROVED"');
  });

  it('shows readable user and entity', () => {
    render(<AuditDetailDialog item={makeItem()} onClose={vi.fn()} />);

    expect(screen.getByText('Elena Quispe Huamán')).toBeInTheDocument();
    expect(screen.getByText('Acción de mejora AM-EPIS-01/2027')).toBeInTheDocument();
  });

  it('renders a creation with only after values', () => {
    render(
      <AuditDetailDialog
        item={makeItem({
          action: 'CREATE',
          before: null,
          after: { code: 'AM-EPIS-01/2027', status: 'IDENTIFIED' },
        })}
        onClose={vi.fn()}
      />,
    );

    const table = screen.getByRole('table');
    expect(within(table).getByText('Código')).toBeInTheDocument();
    expect(within(table).getByText('AM-EPIS-01/2027')).toBeInTheDocument();
    expect(within(table).getByText('Estado')).toBeInTheDocument();
    expect(within(table).getByText('Identificada')).toBeInTheDocument();
  });
});
