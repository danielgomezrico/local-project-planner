import chokidar, { type FSWatcher } from 'chokidar';

export interface FileWatcherHandle {
  close(): Promise<void>;
}

export interface FileWatcherPort {
  watch(
    paths: string[],
    options: { debounceMs: number; onChange: (changedPath: string) => void }
  ): FileWatcherHandle;
}

export class ChokidarFileWatcher implements FileWatcherPort {
  watch(
    paths: string[],
    options: { debounceMs: number; onChange: (changedPath: string) => void }
  ): FileWatcherHandle {
    if (paths.length === 0) {
      return { async close() {} };
    }

    const watcher: FSWatcher = chokidar.watch(paths, {
      ignoreInitial: true,
      persistent: true,
      depth: 4,
      ignored: /(^|[/\\])(\.git|node_modules|dist|coverage|LOCK)([/\\]|$)|\.lock$|\.tmp$/
    });

    let timer: NodeJS.Timeout | null = null;
    let lastPath = '';

    const schedule = (filePath: string) => {
      lastPath = filePath;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        options.onChange(lastPath);
      }, options.debounceMs);
    };

    watcher.on('add', schedule);
    watcher.on('change', schedule);
    watcher.on('unlink', schedule);
    watcher.on('addDir', schedule);

    return {
      async close() {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        await watcher.close();
      }
    };
  }
}
