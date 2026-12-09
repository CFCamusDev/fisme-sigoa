export interface AlignmentRenderAttribute {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface AlignmentRenderCourse {
  readonly id: string;
  readonly cycle: number;
  readonly code: string;
  readonly name: string;
  readonly credits: number;
}

export interface AlignmentRenderMark {
  readonly courseId: string;
  readonly attributeId: string;
  readonly mark: string;
}

export interface BuildAlignmentRenderDataInput {
  readonly attributes: readonly AlignmentRenderAttribute[];
  readonly courses: readonly AlignmentRenderCourse[];
  readonly marks: readonly AlignmentRenderMark[];
}

export interface AlignmentRenderData {
  readonly scalars: Readonly<Record<string, string>>;
  readonly collections: Readonly<Record<string, readonly Readonly<Record<string, string>>[]>>;
}

/** Construye escalares y colecciones (incluyendo `courses[i].attributes`) para la plantilla FO-08. */
export function buildAlignmentRenderData(
  input: BuildAlignmentRenderDataInput,
): AlignmentRenderData {
  const markMap = new Map<string, string>();
  for (const item of input.marks) {
    markMap.set(`${item.courseId}::${item.attributeId}`, item.mark);
  }

  const collections: Record<string, readonly Readonly<Record<string, string>>[]> = {
    attributes: input.attributes.map((attribute) => ({
      'attributes.code': attribute.code,
      'attributes.name': attribute.name,
    })),
    courses: input.courses.map((course, index) => ({
      'courses.number': String(index + 1),
      'courses.cycle': String(course.cycle),
      'courses.code': course.code,
      'courses.name': course.name,
      'courses.credits': String(course.credits),
    })),
  };

  input.courses.forEach((course, courseIndex) => {
    collections[`courses[${courseIndex}].attributes`] = input.attributes.map((attribute) => ({
      'courses.mark': markMap.get(`${course.id}::${attribute.id}`) ?? '',
    }));
  });

  return {
    scalars: {},
    collections,
  };
}
