import type {
  ListSessionsResponse,
  ProcessExecutionDto,
  SessionAttendeeRosterItem,
  SessionAttendeesResponse,
  SessionConvocationDto,
  SessionConvocationOverview,
  SessionDto,
  SessionEvidenceDto,
  SessionListItemDto,
} from '@sigoa/shared';

export const SAMPLE_SESSION_DTO: SessionDto = {
  id: 'sess-1',
  stakeholderType: 'EMPLOYER',
  stakeholderListId: 'list-1',
  sessionDate: '2026-11-20',
  startTime: '10:00',
  modality: 'VIRTUAL',
  meetingUrl: 'https://meet.example.com/emp-2026',
  recordingUrl: 'https://drive.example.com/emp-2026',
  executionIds: ['exec-1', 'exec-2', 'exec-3'],
  createdAt: '2026-11-17T15:00:00.000Z',
  updatedAt: '2026-11-17T15:00:00.000Z',
};

export const SAMPLE_SESSION_LIST_ITEM: SessionListItemDto = {
  ...SAMPLE_SESSION_DTO,
  attendeeCount: 3,
  surveyStatus: null,
  minuteStatus: null,
};

export function makeSessionsResponse(
  items: readonly (SessionListItemDto | SessionDto)[] = [SAMPLE_SESSION_LIST_ITEM],
  overrides?: Partial<ListSessionsResponse>,
): ListSessionsResponse {
  return {
    items: items.map((item) =>
      'attendeeCount' in item
        ? item
        : { ...item, attendeeCount: 0, surveyStatus: null, minuteStatus: null },
    ),
    total: overrides?.total ?? items.length,
    page: overrides?.page ?? 1,
    pageSize: overrides?.pageSize ?? 20,
  };
}

export const SAMPLE_OPEN_EXECUTIONS: readonly ProcessExecutionDto[] = [
  {
    id: 'exec-1',
    type: 'P613',
    name: 'Revisión OE 2026',
    year: 2026,
    semesterId: null,
    semesterCode: null,
    catalogVersionId: 'cv-1',
    catalogVersionNumber: 1,
    status: 'PLANNED',
    voidReason: null,
    createdAt: '2026-11-10T10:00:00.000Z',
    updatedAt: '2026-11-10T10:00:00.000Z',
  },
  {
    id: 'exec-2',
    type: 'P612',
    name: 'Medición OE 2026',
    year: 2026,
    semesterId: null,
    semesterCode: null,
    catalogVersionId: 'cv-1',
    catalogVersionNumber: 1,
    status: 'IN_PROGRESS',
    voidReason: null,
    createdAt: '2026-11-10T10:00:00.000Z',
    updatedAt: '2026-11-10T10:00:00.000Z',
  },
  {
    id: 'exec-3',
    type: 'P623',
    name: 'Medición indirecta AG 2026',
    year: 2026,
    semesterId: null,
    semesterCode: null,
    catalogVersionId: 'cv-1',
    catalogVersionNumber: 1,
    status: 'PLANNED',
    voidReason: null,
    createdAt: '2026-11-10T10:00:00.000Z',
    updatedAt: '2026-11-10T10:00:00.000Z',
  },
];

export const SAMPLE_ATTENDEE_ROSTER: readonly SessionAttendeeRosterItem[] = [
  {
    listMemberId: 'mem-1',
    fullName: 'Ana Pérez',
    institution: 'Empresa A',
    ruc: null,
    representative: null,
    memberPosition: 'Analista',
    attended: true,
    position: 'Gerente de TI',
  },
  {
    listMemberId: 'mem-2',
    fullName: 'Luis Torres',
    institution: 'Empresa B',
    ruc: null,
    representative: null,
    memberPosition: 'Jefe de Área',
    attended: false,
    position: null,
  },
];

export function makeSessionAttendeesResponse(
  overrides?: Partial<SessionAttendeesResponse>,
): SessionAttendeesResponse {
  const items = overrides?.items ?? [...SAMPLE_ATTENDEE_ROSTER];
  return {
    sessionId: overrides?.sessionId ?? 'sess-1',
    stakeholderListId:
      overrides && 'stakeholderListId' in overrides
        ? (overrides.stakeholderListId ?? null)
        : 'list-1',
    attendeeCount: overrides?.attendeeCount ?? items.filter((item) => item.attended).length,
    items,
  };
}

export function makeConvocationDto(
  overrides?: Partial<SessionConvocationDto>,
): SessionConvocationDto {
  return {
    id: 'conv-1',
    sessionId: 'sess-1',
    kind: 'CONVOCATION',
    message: null,
    snapshot: {
      sessionDate: '2099-12-10',
      startTime: '10:00',
      modality: 'VIRTUAL',
      meetingUrl: 'https://meet.example.com/room',
    },
    summary: { sent: 1, failed: 1, pending: 0, withoutEmail: 0 },
    createdBy: 'user-1',
    createdAt: '2026-12-02T15:00:00.000Z',
    recipients: [
      {
        id: 'rcp-1',
        listMemberId: 'mem-1',
        fullName: 'Ana Pérez',
        status: 'SENT',
        failureReason: null,
        sentAt: '2026-12-02T15:00:01.000Z',
      },
      {
        id: 'rcp-2',
        listMemberId: 'mem-2',
        fullName: 'Luis Torres',
        status: 'FAILED',
        failureReason: 'DELIVERY_FAILED',
        sentAt: null,
      },
    ],
    ...overrides,
  };
}

export function makeConvocationOverview(
  overrides?: Partial<SessionConvocationOverview>,
): SessionConvocationOverview {
  return {
    sessionId: 'sess-1',
    status: 'NOT_CONVOKED',
    preview: {
      sessionDate: '2099-12-10',
      startTime: '10:00',
      modality: 'VIRTUAL',
      meetingUrl: 'https://meet.example.com/room',
    },
    eligibility: { withEmailCount: 2, withoutEmail: [] },
    canConvoke: true,
    convokeBlockReason: null,
    change: { changed: false, fields: [] },
    canUpdate: false,
    updateBlockReason: 'NOT_CONVOKED',
    retryableCount: 0,
    inProgress: false,
    latest: null,
    history: [],
    ...overrides,
  };
}

export function makeSessionEvidence(overrides?: Partial<SessionEvidenceDto>): SessionEvidenceDto {
  return {
    id: 'evi-1',
    sessionId: 'sess-1',
    kind: 'PHOTO',
    description: 'Foto del grupo reunido',
    fileName: 'grupo.jpg',
    url: 'https://res.example.com/session-evidences/grupo.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 2 * 1024 * 1024,
    sha256: 'a'.repeat(64),
    uploadedById: 'user-1',
    frozen: false,
    createdAt: '2026-12-02T15:00:00.000Z',
    ...overrides,
  };
}
