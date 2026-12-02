import { describe, expect, it } from 'vitest';
import { EmailDeliveryError } from '../email-delivery-error.js';
import { renderEmailTemplate } from '../email-templates.js';

describe('survey-invitation email template (HU-036, T-036-08)', () => {
  const baseVars = {
    names: 'Ana Torres',
    surveyTitle: 'Encuesta Empleadores 2026',
    surveyUrl: 'https://sigoa.example.com/encuesta/tok-123',
    expiresAt: '08/12/2026',
    logoUrl: 'https://sigoa.example.com/assets/logo.png',
  };

  it('renders the link, the title and the expiry', () => {
    const rendered = renderEmailTemplate('survey-invitation', baseVars);

    expect(rendered.templateVersion).toBe(1);
    expect(rendered.html).toContain(baseVars.surveyUrl);
    expect(rendered.html).toContain(baseVars.surveyTitle);
    expect(rendered.html).toContain(baseVars.expiresAt);
    expect(rendered.html).toContain(baseVars.logoUrl);
    expect(rendered.text).toContain(baseVars.surveyUrl);
    expect(rendered.text).toContain(baseVars.surveyTitle);
    expect(rendered.text).toContain(baseVars.expiresAt);
  });

  it('escapes hostile names and titles', () => {
    const rendered = renderEmailTemplate('survey-invitation', {
      ...baseVars,
      names: '<script>alert("xss")</script>',
      surveyTitle: 'Encuesta <img src=x onerror=alert(1)>',
    });

    expect(rendered.html).not.toContain('<script>');
    expect(rendered.html).not.toContain('<img src=x');
    expect(rendered.html).toContain('&lt;script&gt;');
  });

  it('rejects variables outside the schema', () => {
    expect(() =>
      renderEmailTemplate('survey-invitation', {
        ...baseVars,
        surveyUrl: 'not-a-url',
      }),
    ).toThrow(EmailDeliveryError);

    expect(() =>
      renderEmailTemplate('survey-invitation', {
        names: '',
        surveyTitle: 'Encuesta',
        surveyUrl: baseVars.surveyUrl,
        expiresAt: baseVars.expiresAt,
        logoUrl: baseVars.logoUrl,
      }),
    ).toThrow(EmailDeliveryError);
  });
});
