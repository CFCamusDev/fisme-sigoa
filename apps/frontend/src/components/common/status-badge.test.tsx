import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from './status-badge';
import { STATUS, TONE_CLASSES } from '@/lib/status';
import { expectStatusCoverage } from '@/test/status-coverage';

const GLOSSARY_STATUSES = [
  'PLANNED',
  'IN_PROGRESS',
  'CONSOLIDATING',
  'PENDING_APPROVAL',
  'CLOSED',
  'VOIDED',
  'DRAFT',
  'IN_REVIEW',
  'IN_VALIDATION',
  'SIGNED',
  'REGISTERED',
  'APPROVED',
  'PUBLISHED',
  'OBSOLETE',
  'PENDING',
  'SENT',
  'FAILED',
  'ANSWERED',
  'EXPIRED',
  'REVOKED',
  'RETURNED',
  'REVIEWED',
  'IDENTIFIED',
  'IN_FOLLOW_UP',
  'IMPLEMENTED',
  'EVALUATED',
  'CURRENT',
  'HISTORICAL',
  'PENDING_ACTIVATION',
  'ACTIVE',
  'INACTIVE',
  'NOT_EVALUATED',
  'MET',
  'NOT_MET',
  'MISSING_DATA',
  'COMPLETED',
] as const;

describe('StatusBadge and status coverage', () => {
  it('covers all 31 glossary statuses plus MET, NOT_MET, FAILED, MISSING_DATA and COMPLETED in STATUS map', () => {
    expectStatusCoverage(GLOSSARY_STATUSES);
    expect(Object.keys(STATUS)).toHaveLength(36);
  });

  it('renders the failed delivery status with icon and text, never color alone', () => {
    const { container } = render(<StatusBadge status="FAILED" />);

    expect(screen.getByText('Fallida')).toBeInTheDocument();
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('renders badge with icon and localized label', () => {
    const { container } = render(<StatusBadge status="SIGNED" />);

    const badge = screen.getByText('Firmada');
    expect(badge).toBeInTheDocument();

    const icon = container.querySelector('svg');
    expect(icon).toBeInTheDocument();
    expect(icon).toHaveAttribute('aria-hidden', 'true');
  });

  it('allows overriding label, e.g. for RETURNED as "Observado"', () => {
    render(<StatusBadge status="RETURNED" label="Observado" />);

    expect(screen.getByText('Observado')).toBeInTheDocument();
  });

  it('uses design token tone classes without arbitrary color utilities', () => {
    const forbiddenPattern =
      /(neutral|slate|gray|zinc|stone|sky|red|green|amber|blue|orange|yellow)-\d+/;
    for (const [tone, classes] of Object.entries(TONE_CLASSES)) {
      expect(
        forbiddenPattern.test(classes),
        `Tone "${tone}" contains arbitrary colors: ${classes}`,
      ).toBe(false);
    }
  });
});
