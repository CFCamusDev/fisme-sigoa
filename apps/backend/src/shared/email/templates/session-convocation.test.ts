import { describe, expect, it } from 'vitest';
import { EmailDeliveryError } from '../email-delivery-error.js';
import { renderEmailTemplate } from '../email-templates.js';

describe('session-convocation email template (HU-083, T-083-05)', () => {
  const baseVars = {
    names: 'Ana Torres',
    kind: 'CONVOCATION' as const,
    sessionDate: '10/12/2026',
    startTime: '10:00',
    modality: 'VIRTUAL' as const,
    meetingUrl: 'https://meet.example.com/room-1',
    message: 'Traer su laptop.',
    logoUrl: 'https://sigoa.example.com/assets/logo.png',
  };

  it('renders date, time, message, meeting link and official logo', () => {
    const rendered = renderEmailTemplate('session-convocation', baseVars);

    expect(rendered.templateVersion).toBe(1);
    for (const content of [rendered.html, rendered.text]) {
      expect(content).toContain('10/12/2026');
      expect(content).toContain('10:00');
      expect(content).toContain('Traer su laptop.');
      expect(content).toContain(baseVars.meetingUrl);
    }
    expect(rendered.html).toContain(baseVars.logoUrl);
    expect(rendered.html).toContain('Convocatoria a sesión');
  });

  it('in-person email has no links even if a meeting url is passed', () => {
    const rendered = renderEmailTemplate('session-convocation', {
      ...baseVars,
      modality: 'IN_PERSON',
    });

    expect(rendered.html).not.toContain('meet.example.com');
    expect(rendered.text).not.toContain('meet.example.com');
    expect(rendered.html).not.toContain('<a ');
    expect(rendered.text).toContain('Presencial');
  });

  it('hybrid email explains the link is for those who cannot attend in person', () => {
    const rendered = renderEmailTemplate('session-convocation', {
      ...baseVars,
      modality: 'HYBRID',
    });

    expect(rendered.html).toContain('para conectarte si no puedes asistir de forma presencial');
    expect(rendered.text).toContain(baseVars.meetingUrl);
  });

  it('update email says it carries the current data', () => {
    const rendered = renderEmailTemplate('session-convocation', { ...baseVars, kind: 'UPDATE' });

    expect(rendered.html).toContain('Actualización de la sesión');
    expect(rendered.text).toContain('datos vigentes');
  });

  it('rejects the recording url and any unknown variable', () => {
    expect(() =>
      renderEmailTemplate('session-convocation', {
        ...baseVars,
        recordingUrl: 'https://rec.example.com/secret',
      }),
    ).toThrow(EmailDeliveryError);
  });

  it('rejects a message longer than 500 characters and an invalid link', () => {
    expect(() =>
      renderEmailTemplate('session-convocation', { ...baseVars, message: 'a'.repeat(501) }),
    ).toThrow(EmailDeliveryError);
    expect(() =>
      renderEmailTemplate('session-convocation', { ...baseVars, meetingUrl: 'not-a-url' }),
    ).toThrow(EmailDeliveryError);
  });

  it('escapes the committee message and keeps line breaks', () => {
    const rendered = renderEmailTemplate('session-convocation', {
      ...baseVars,
      message: '<script>alert(1)</script>\nSala 2',
    });

    expect(rendered.html).not.toContain('<script>');
    expect(rendered.html).toContain('&lt;script&gt;');
    expect(rendered.html).toContain('<br>Sala 2');
  });
});
