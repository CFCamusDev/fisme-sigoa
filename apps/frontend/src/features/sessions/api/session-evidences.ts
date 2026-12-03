import {
  type AddSessionEvidenceLinkBody,
  listSessionEvidencesResponseSchema,
  sessionEvidenceDtoSchema,
  type FileEvidenceKind,
  type ListSessionEvidencesResponse,
  type SessionEvidenceDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface UploadSessionEvidenceVariables {
  readonly sessionId: string;
  readonly file: File;
  readonly kind: FileEvidenceKind;
  readonly description: string;
}

export async function listSessionEvidences(
  sessionId: string,
): Promise<ListSessionEvidencesResponse> {
  const response = await apiClient.get<unknown>(
    `/sessions/${encodeURIComponent(sessionId)}/evidences`,
  );
  return listSessionEvidencesResponseSchema.parse(response.data);
}

/**
 * Sube la evidencia (HU-041, CA1): el archivo viaja como cuerpo binario con su propio `Content-Type`
 * (el valor por defecto del cliente es JSON y se sobrescribe) y los metadatos en la query.
 */
export async function uploadSessionEvidence(
  variables: UploadSessionEvidenceVariables,
): Promise<SessionEvidenceDto> {
  const { sessionId, file, kind, description } = variables;
  const response = await apiClient.post<unknown>(
    `/sessions/${encodeURIComponent(sessionId)}/evidences`,
    file,
    {
      params: { kind, description, fileName: file.name },
      headers: { 'Content-Type': file.type },
    },
  );
  return sessionEvidenceDtoSchema.parse(response.data);
}

export interface AddSessionEvidenceLinkVariables extends AddSessionEvidenceLinkBody {
  readonly sessionId: string;
}

/** Registra un enlace como evidencia (sin archivo): cuerpo JSON con `url` y `description`. */
export async function addSessionEvidenceLink({
  sessionId,
  url,
  description,
}: AddSessionEvidenceLinkVariables): Promise<SessionEvidenceDto> {
  const response = await apiClient.post<unknown>(
    `/sessions/${encodeURIComponent(sessionId)}/evidences/links`,
    { url, description },
  );
  return sessionEvidenceDtoSchema.parse(response.data);
}

export async function deleteSessionEvidence(evidenceId: string): Promise<void> {
  await apiClient.delete(`/evidences/${encodeURIComponent(evidenceId)}`);
}
