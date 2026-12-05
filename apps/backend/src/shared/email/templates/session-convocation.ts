import { z } from 'zod';
import { escapeHtml, type TemplateDefinition } from '../template-types.js';
import { EMAIL_THEME } from './account-activation.js';

/** Sin `recordingUrl`: el enlace de grabación es interno y nunca se envía (HU-083, RN-060). */
export const sessionConvocationVariablesSchema = z
  .object({
    names: z.string().min(1),
    kind: z.enum(['CONVOCATION', 'UPDATE']),
    sessionDate: z.string().min(1),
    startTime: z.string().min(1),
    modality: z.enum(['VIRTUAL', 'IN_PERSON', 'HYBRID']),
    message: z.string().max(500).optional(),
    meetingUrl: z.string().url().optional(),
    logoUrl: z.string().url(),
  })
  .strict();

export type SessionConvocationVariables = z.infer<typeof sessionConvocationVariablesSchema>;

const MODALITY_LABELS: Record<SessionConvocationVariables['modality'], string> = {
  VIRTUAL: 'Virtual',
  IN_PERSON: 'Presencial',
  HYBRID: 'Híbrida',
};

const FONT = "'Segoe UI','Open Sans',Arial,Helvetica,sans-serif";

export const sessionConvocationTemplate: TemplateDefinition<SessionConvocationVariables> = {
  version: 1,
  variablesSchema: sessionConvocationVariablesSchema,
  render: (vars) => {
    const isUpdate = vars.kind === 'UPDATE';
    const heading = isUpdate ? 'Actualización de la sesión' : 'Convocatoria a sesión';
    const intro = isUpdate
      ? 'Los datos de la sesión cambiaron. Estos son los datos vigentes:'
      : 'Te convocamos a la siguiente sesión del proceso de mejora continua de la Escuela Profesional de Ingeniería de Sistemas:';
    const modalityLabel = MODALITY_LABELS[vars.modality];
    const meetingUrl = vars.modality === 'IN_PERSON' ? undefined : vars.meetingUrl;
    const connectNote =
      vars.modality === 'HYBRID'
        ? 'para conectarte si no puedes asistir de forma presencial'
        : 'para conectarte a la reunión';

    const names = escapeHtml(vars.names);
    const sessionDate = escapeHtml(vars.sessionDate);
    const startTime = escapeHtml(vars.startTime);
    const logoUrl = escapeHtml(vars.logoUrl);
    const messageHtml = vars.message
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;"><tr>
        <td style="background:${EMAIL_THEME.brandAccentBg};border-left:4px solid ${EMAIL_THEME.brandPrimary};border-radius:4px;padding:12px 16px;font-size:14px;line-height:20px;color:${EMAIL_THEME.textPrimary};"><strong>Mensaje del Comité:</strong><br>${escapeHtml(vars.message).replace(/\r?\n/g, '<br>')}</td></tr></table>`
      : '';
    const linkHtml = meetingUrl
      ? `<p style="margin:0 0 6px;font-size:14px;line-height:20px;color:${EMAIL_THEME.textSecondary};">Enlace de la reunión (${escapeHtml(connectNote)}):</p>
      <p style="margin:0 0 24px;font-size:14px;line-height:20px;word-break:break-all;"><a href="${escapeHtml(meetingUrl)}" target="_blank" style="color:${EMAIL_THEME.link};text-decoration:underline;">${escapeHtml(meetingUrl)}</a></p>`
      : '';

    const html = `<!doctype html>
<html lang="es" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${heading} — FISME-SIGOA</title>
</head>
<body style="margin:0;padding:0;background:${EMAIL_THEME.background};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${EMAIL_THEME.background};">
<tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:${EMAIL_THEME.cardBg};border:1px solid ${EMAIL_THEME.border};border-radius:12px;overflow:hidden;font-family:${FONT};">
    <tr><td bgcolor="${EMAIL_THEME.brandPrimary}" style="background:${EMAIL_THEME.brandPrimary};padding:18px 28px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="padding-right:14px;"><img src="${logoUrl}" width="48" height="48" alt="Universidad Nacional Toribio Rodríguez de Mendoza de Amazonas" style="display:block;border:0;width:48px;height:48px;"></td>
        <td style="font-family:${FONT};color:${EMAIL_THEME.cardBg};">
          <div style="font-size:11px;line-height:16px;letter-spacing:1px;text-transform:uppercase;color:${EMAIL_THEME.brandLight};">EPIS · UNTRM</div>
          <div style="font-size:20px;line-height:26px;font-weight:700;color:${EMAIL_THEME.cardBg};">FISME-SIGOA</div>
        </td></tr></table>
    </td></tr>
    <tr><td style="padding:32px 28px 8px;font-family:${FONT};">
      <h1 style="margin:0 0 16px;font-size:24px;line-height:32px;font-weight:700;color:${EMAIL_THEME.textPrimary};">${heading}</h1>
      <p style="margin:0 0 16px;font-size:16px;line-height:24px;color:${EMAIL_THEME.textPrimary};">Hola, ${names}:</p>
      <p style="margin:0 0 16px;font-size:16px;line-height:24px;color:${EMAIL_THEME.textPrimary};">${intro}</p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;font-size:16px;line-height:24px;color:${EMAIL_THEME.textPrimary};">
        <tr><td style="padding:2px 16px 2px 0;font-weight:700;">Fecha</td><td>${sessionDate}</td></tr>
        <tr><td style="padding:2px 16px 2px 0;font-weight:700;">Hora</td><td>${startTime}</td></tr>
        <tr><td style="padding:2px 16px 2px 0;font-weight:700;">Modalidad</td><td>${modalityLabel}</td></tr>
      </table>
      ${messageHtml}
      ${linkHtml}
    </td></tr>
    <tr><td style="padding:20px 28px;background:${EMAIL_THEME.background};border-top:1px solid ${EMAIL_THEME.border};font-family:${FONT};font-size:12px;line-height:18px;color:${EMAIL_THEME.textSecondary};">
      <strong style="color:${EMAIL_THEME.textPrimary};">Universidad Nacional Toribio Rodríguez de Mendoza de Amazonas</strong><br>
      Facultad de Ingeniería de Sistemas y Mecánica Eléctrica · Escuela Profesional de Ingeniería de Sistemas<br>
      Este mensaje se envió de forma automática desde FISME-SIGOA. Por favor, no respondas a este correo.
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;

    const textLines = [
      'FISME-SIGOA — EPIS · UNTRM',
      heading,
      '',
      `Hola, ${vars.names}:`,
      '',
      intro,
      '',
      `Fecha: ${vars.sessionDate}`,
      `Hora: ${vars.startTime}`,
      `Modalidad: ${modalityLabel}`,
    ];
    if (vars.message) {
      textLines.push('', `Mensaje del Comité: ${vars.message}`);
    }
    if (meetingUrl) {
      textLines.push('', `Enlace de la reunión (${connectNote}): ${meetingUrl}`);
    }
    textLines.push(
      '',
      'Universidad Nacional Toribio Rodríguez de Mendoza de Amazonas',
      'Facultad de Ingeniería de Sistemas y Mecánica Eléctrica · Escuela Profesional de Ingeniería de Sistemas',
    );

    return { html, text: textLines.join('\n') };
  },
};
