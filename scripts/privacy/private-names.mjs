import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const SETTINGS = path.join(
  process.env.XDG_CONFIG_HOME ?? path.join(homedir(), '.config'),
  'local-project-planner',
  'private.json'
);

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

export function privateNames(file = SETTINGS) {
  const { replace = {} } = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const names = Object.keys(replace).sort((one, other) => other.length - one.length);
  if (!names.length) return { clean: (text) => text, found: () => [] };
  const any = `(?<![A-Za-z0-9])(?:${names.map(escaped).join('|')})(?![A-Za-z0-9])`;
  return {
    clean: (text) => text.replace(new RegExp(any, 'g'), (name) => replace[name]),
    found: (text) => [...new Set(text.match(new RegExp(any, 'gi')) ?? [])]
  };
}
