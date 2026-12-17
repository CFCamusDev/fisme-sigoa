import { useMemo, useState } from 'react';
import type {
  CourseMeasurementDetailResponseDto,
  MeasurementRecordDetailDto,
  ScoreSelectionItemDto,
} from '@sigoa/shared';
import { Ban, MessageSquare, Save, TriangleAlert, UserX } from 'lucide-react';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { TableCell, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useRegisterScores } from '../hooks';
import {
  getMeasurementErrorMessage,
  NOT_EVALUATED_REASON_LABELS,
} from '../lib/measurement-error-message';
import { IndicatorResultCell } from './indicator-result-cell';

export interface MeasurementRecordRowProps {
  readonly measurementId: string;
  readonly record: MeasurementRecordDetailDto;
  readonly criteria: CourseMeasurementDetailResponseDto['instrument']['criteria'];
  readonly indicators: CourseMeasurementDetailResponseDto['instrument']['indicators'];
  readonly canRegister: boolean;
  readonly onOpenNotEvaluated?: (record: MeasurementRecordDetailDto) => void;
}

export function MeasurementRecordRow({
  measurementId,
  record,
  criteria,
  indicators,
  canRegister,
  onOpenNotEvaluated,
}: MeasurementRecordRowProps) {
  const registerMutation = useRegisterScores();

  const savedScoresByCriterion = useMemo(() => {
    const map: Record<string, string | null> = {};
    for (const criterion of criteria) {
      map[criterion.id] = null;
    }
    for (const score of record.scores) {
      map[score.criterionId] = score.levelId;
    }
    return map;
  }, [criteria, record.scores]);

  const [draftOverrides, setDraftOverrides] = useState<Record<string, string | null>>({});
  const [commentDraft, setCommentDraft] = useState<string | null>(null);
  const [commentOpen, setCommentOpen] = useState(false);

  const effectiveScores = useMemo(() => {
    const merged: Record<string, string | null> = { ...savedScoresByCriterion };
    for (const [criterionId, levelId] of Object.entries(draftOverrides)) {
      merged[criterionId] = levelId;
    }
    return merged;
  }, [savedScoresByCriterion, draftOverrides]);

  const effectiveComment = commentDraft ?? record.teacherComment ?? '';

  const changedScores = useMemo<ScoreSelectionItemDto[]>(() => {
    const diffs: ScoreSelectionItemDto[] = [];
    for (const criterion of criteria) {
      const saved = savedScoresByCriterion[criterion.id] ?? null;
      const current = effectiveScores[criterion.id] ?? null;
      if (current !== saved) {
        diffs.push({ criterionId: criterion.id, levelId: current });
      }
    }
    return diffs;
  }, [criteria, savedScoresByCriterion, effectiveScores]);

  const savedComment = record.teacherComment ?? '';
  const commentChanged = commentDraft !== null && commentDraft.trim() !== savedComment.trim();
  const hasChanges = changedScores.length > 0 || commentChanged;
  const isSaving = registerMutation.isPending;

  const indicatorResultById = useMemo(
    () => new Map(record.indicatorResults.map((result) => [result.indicatorId, result])),
    [record.indicatorResults],
  );

  const handleSave = () => {
    if (!hasChanges || isSaving) {
      return;
    }
    const normalizedComment = commentChanged
      ? effectiveComment.trim().length > 0
        ? effectiveComment.trim()
        : null
      : undefined;

    void registerMutation
      .mutateAsync({
        measurementId,
        studentId: record.studentId,
        scores: changedScores,
        ...(normalizedComment !== undefined ? { teacherComment: normalizedComment } : {}),
      })
      .then(() => {
        setDraftOverrides({});
        setCommentDraft(null);
      })
      .catch(() => undefined);
  };

  const reasonLabel = record.notEvaluatedReason
    ? NOT_EVALUATED_REASON_LABELS[record.notEvaluatedReason]
    : null;
  const isDisabledEnrollment = record.student.enrollmentStatus === 'DISABLED';
  const isRowEditable = canRegister && !isDisabledEnrollment;
  const statusBadgeStatus = isDisabledEnrollment ? 'NOT_EVALUATED' : record.status;
  const statusBadgeLabel = isDisabledEnrollment
    ? 'No evaluado – inhabilitado'
    : record.status === 'EVALUATED'
      ? 'Evaluado'
      : undefined;
  const effectiveReasonLabel = reasonLabel ?? (isDisabledEnrollment ? 'Inhabilitado' : null);

  return (
    <TableRow aria-busy={isSaving} aria-disabled={isDisabledEnrollment || undefined}>
      <TableCell className="align-top font-mono text-xs">{record.student.code}</TableCell>
      <TableCell className="align-top">
        <div className="space-y-1">
          <p className="font-medium text-foreground">{record.student.fullName}</p>
          {record.student.enrollmentStatus === 'DISABLED' ? (
            <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Ban className="size-3.5" aria-hidden="true" />
              Matrícula inhabilitada
            </p>
          ) : null}
          {hasChanges ? (
            <p className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs bg-warning-soft text-warning">
              <TriangleAlert className="size-3.5" aria-hidden="true" />
              Cambios sin guardar
            </p>
          ) : null}
          {registerMutation.isError ? (
            <p role="alert" className="text-xs text-destructive">
              {getMeasurementErrorMessage(
                registerMutation.error,
                'No se pudieron guardar los puntajes.',
              )}
            </p>
          ) : null}
        </div>
      </TableCell>
      <TableCell className="align-top">
        <div className="space-y-1">
          <StatusBadge status={statusBadgeStatus} label={statusBadgeLabel} />
          {effectiveReasonLabel ? (
            <p className="text-xs text-muted-foreground">
              {effectiveReasonLabel}
              {record.notEvaluatedDetail ? `: ${record.notEvaluatedDetail}` : ''}
            </p>
          ) : null}
        </div>
      </TableCell>
      {criteria.map((criterion) => {
        const selectedLevelId = effectiveScores[criterion.id] ?? '';
        return (
          <TableCell key={criterion.id} className="align-top">
            <select
              aria-label={`Criterio ${criterion.order} de ${record.student.fullName}`}
              className="h-9 w-full min-w-32 rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              value={selectedLevelId}
              disabled={!isRowEditable || isSaving}
              onChange={(event) => {
                const value = event.target.value;
                setDraftOverrides((prev) => ({
                  ...prev,
                  [criterion.id]: value === '' ? null : value,
                }));
              }}
            >
              <option value="">Sin asignar</option>
              {criterion.levels.map((level) => (
                <option key={level.id} value={level.id}>
                  {level.label} ({level.score})
                </option>
              ))}
            </select>
          </TableCell>
        );
      })}
      {indicators.map((indicator) => (
        <TableCell key={indicator.id} className="align-top">
          <IndicatorResultCell result={indicatorResultById.get(indicator.id)} />
        </TableCell>
      ))}
      <TableCell className="align-top">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-1.5">
            {isRowEditable ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  disabled={!hasChanges || isSaving}
                  onClick={handleSave}
                >
                  <Save className="mr-1 size-3.5" aria-hidden="true" />
                  {isSaving ? 'Guardando…' : 'Guardar'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isSaving}
                  onClick={() => setCommentOpen((prev) => !prev)}
                >
                  <MessageSquare className="mr-1 size-3.5" aria-hidden="true" />
                  Comentario
                </Button>
                {onOpenNotEvaluated ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isSaving}
                    onClick={() => onOpenNotEvaluated(record)}
                  >
                    <UserX className="mr-1 size-3.5" aria-hidden="true" />
                    No evaluado
                  </Button>
                ) : null}
              </>
            ) : null}
          </div>
          {commentOpen ? (
            <Textarea
              aria-label={`Comentario del docente para ${record.student.fullName}`}
              placeholder="Comentario opcional del docente…"
              rows={2}
              value={effectiveComment}
              disabled={!isRowEditable || isSaving}
              onChange={(event) => setCommentDraft(event.target.value)}
            />
          ) : null}
        </div>
      </TableCell>
    </TableRow>
  );
}
