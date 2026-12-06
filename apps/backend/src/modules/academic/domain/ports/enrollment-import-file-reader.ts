import type { RawEnrollmentImportRow } from '../policies/analyze-enrollment-import.js';

export interface EnrollmentImportFileReader {
  read(buffer: Buffer): Promise<readonly RawEnrollmentImportRow[]>;
}
