export interface MeasurementThresholdReader {
  resolve(semesterCode: string): Promise<number>;
}
