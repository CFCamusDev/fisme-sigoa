export interface ConvocationActorReader {
  /** Nombre completo de quien convocó, por id; los ids desconocidos no aparecen en el mapa. Nunca el correo. */
  findNames(userIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
