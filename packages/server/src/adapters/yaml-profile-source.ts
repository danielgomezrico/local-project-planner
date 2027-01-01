import fs from 'node:fs/promises';
import path from 'node:path';
import { checkProfile, PROJECT_FILE, type ProfileRead } from '@local-project-planner/shared';
import { parse } from 'yaml';
import type { ProjectProfilePort } from '../ports/project-profile-port.js';

export class YamlProfileSource implements ProjectProfilePort {
  async read(projectPath: string): Promise<ProfileRead> {
    try {
      const text = await fs.readFile(path.join(projectPath, PROJECT_FILE), 'utf8');
      return checkProfile(parse(text));
    } catch (failure) {
      const { code, message } = failure as NodeJS.ErrnoException;
      return code === 'ENOENT' ? { state: 'missing' } : { state: 'bad', error: message };
    }
  }
}
