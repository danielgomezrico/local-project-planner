import { w } from '@local-project-planner/shared';

export interface PreferenceStorePort {
  read(name: string): string | null;
  write(name: string, value: string): void;
}

export class BrowserPreferenceStore implements PreferenceStorePort {
  read(name: string): string | null {
    try {
      return window.localStorage.getItem(name);
    } catch {
      return null;
    }
  }

  write(name: string, value: string): void {
    try {
      window.localStorage.setItem(name, value);
    } catch {
      w(`The browser does not keep the choice of ${name}.`);
    }
  }
}
