import type { ProfileRead } from '@local-project-planner/shared';

export interface ProjectProfilePort {
  read(projectPath: string): Promise<ProfileRead>;
}
