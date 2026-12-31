export interface LastCommitPort {
  readAll(projectPaths: string[]): Promise<ReadonlyMap<string, string | null>>;
}
