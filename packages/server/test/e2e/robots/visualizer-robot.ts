import type {
  DiscoveredAgentSession,
  WorkspaceNavigationState,
  WorkspaceSnapshot
} from '@beads-viz/shared';

export interface VisualizerDriver {
  getSnapshot(): Promise<{
    snapshot: WorkspaceSnapshot | null;
    navigation?: WorkspaceNavigationState;
  }>;
  switchWorkspace(
    rootPath: string
  ): Promise<{ snapshot: WorkspaceSnapshot; navigation?: WorkspaceNavigationState }>;
  navigateUp(): Promise<{ snapshot: WorkspaceSnapshot; navigation?: WorkspaceNavigationState }>;
  listSessions(): Promise<{
    sessions: DiscoveredAgentSession[];
    availability: { agy: boolean; claude: boolean };
  }>;
  close(): Promise<void>;
}

export class VisualizerRobot {
  constructor(private readonly driver: VisualizerDriver) {}

  async openWorkspace(rootPath: string) {
    return this.driver.switchWorkspace(rootPath);
  }

  async goUpToParentFolder() {
    return this.driver.navigateUp();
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
