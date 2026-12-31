import type { ProfileRead } from '@beads-viz/shared';

export interface ProjectProfilePort {
  read(projectPath: string): Promise<ProfileRead>;
}
