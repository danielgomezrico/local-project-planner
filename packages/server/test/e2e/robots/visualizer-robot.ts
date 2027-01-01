import type { DiscoveredAgentSession, WorkspaceSnapshot } from '@local-project-planner/shared';

export interface VisualizerDriver {
  getSnapshot(): Promise<{ snapshot: WorkspaceSnapshot | null }>;
  setFolders(folders: string[]): Promise<{ snapshot?: WorkspaceSnapshot; error?: string }>;
  listSessions(): Promise<{
    sessions: DiscoveredAgentSession[];
    availability: { agy: boolean; claude: boolean };
  }>;
  close(): Promise<void>;
}

export class VisualizerRobot {
  constructor(private readonly driver: VisualizerDriver) {}

  async keepProjectsIn(...folders: string[]) {
    const { snapshot, error } = await this.driver.setFolders(folders);
    return { projects: snapshot?.projects.map(({ name }) => name) ?? null, error };
  }

  async readCurrentView() {
    return this.driver.getSnapshot();
  }

  async listAvailableAgentSessions() {
    return this.driver.listSessions();
  }

  async teardown() {
    await this.driver.close();
  }
}
