import type { RawCourseImportRow } from '../policies/analyze-course-import.js';

export interface CourseImportFileReader {
  read(buffer: Buffer): Promise<readonly RawCourseImportRow[]>;
}
