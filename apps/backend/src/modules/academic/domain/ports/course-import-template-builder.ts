export interface CourseImportTemplateBuilder {
  build(): Promise<Buffer>;
}
