import type {
  AddSessionEvidenceLinkBody,
  EvidenceIdParam,
  SessionIdParam,
  UploadSessionEvidenceQuery,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { ValidationError } from '../../../../shared/errors/app-error.js';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { AddSessionEvidenceLinkUseCase } from '../../application/add-session-evidence-link.js';
import type { DeleteSessionEvidenceUseCase } from '../../application/delete-session-evidence.js';
import type { ListSessionEvidencesUseCase } from '../../application/list-session-evidences.js';
import type { UploadSessionEvidenceUseCase } from '../../application/upload-session-evidence.js';

export interface SessionEvidencesControllerDependencies {
  readonly uploadSessionEvidenceUseCase: UploadSessionEvidenceUseCase;
  readonly listSessionEvidencesUseCase: ListSessionEvidencesUseCase;
  readonly deleteSessionEvidenceUseCase: DeleteSessionEvidenceUseCase;
  readonly addSessionEvidenceLinkUseCase: AddSessionEvidenceLinkUseCase;
}

/** Controlador de las evidencias de sesión (HU-041): `/sessions/:id/evidences` y `/evidences/:id`. */
export class SessionEvidencesController {
  constructor(private readonly deps: SessionEvidencesControllerDependencies) {}

  uploadEvidence: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, query } = getValidated<unknown, SessionIdParam, UploadSessionEvidenceQuery>(
        res,
      );

      // Sin cuerpo o con otro `Content-Type`, `express.raw` no produce un Buffer (CA2).
      const content: unknown = req.body;
      if (!Buffer.isBuffer(content) || content.length === 0) {
        throw new ValidationError(
          'Envía el archivo como cuerpo de la solicitud (JPG, PNG o PDF, máximo 10 MB).',
        );
      }
      const mimeType = (req.headers['content-type'] ?? '').split(';')[0]?.trim() ?? '';

      const response = await this.deps.uploadSessionEvidenceUseCase.execute({
        actorId,
        ip,
        sessionId: params.id,
        kind: query.kind,
        description: query.description,
        fileName: query.fileName,
        mimeType,
        content,
      });

      res.setHeader('Cache-Control', 'no-store').status(201).json(response);
    } catch (error) {
      next(error);
    }
  };

  addLink: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<AddSessionEvidenceLinkBody, SessionIdParam>(res);

      const response = await this.deps.addSessionEvidenceLinkUseCase.execute({
        actorId,
        ip,
        sessionId: params.id,
        url: body.url,
        description: body.description,
      });

      res.setHeader('Cache-Control', 'no-store').status(201).json(response);
    } catch (error) {
      next(error);
    }
  };

  listEvidences: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params } = getValidated<unknown, SessionIdParam>(res);

      const response = await this.deps.listSessionEvidencesUseCase.execute({
        actorId,
        sessionId: params.id,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  deleteEvidence: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params } = getValidated<unknown, EvidenceIdParam>(res);

      await this.deps.deleteSessionEvidenceUseCase.execute({
        actorId,
        ip,
        evidenceId: params.id,
      });

      res.setHeader('Cache-Control', 'no-store').status(204).end();
    } catch (error) {
      next(error);
    }
  };
}
