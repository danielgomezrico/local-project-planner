import { execFileSync } from 'node:child_process';
import { globSync, readFileSync, writeFileSync } from 'node:fs';

const run = (command, ...args) => execFileSync(command, args, { stdio: 'inherit' });
const ask = (command, ...args) => execFileSync(command, args, { encoding: 'utf8' }).trim();
const nvm = (order) => ask('bash', '-c', `. "\${NVM_DIR:-$HOME/.nvm}/nvm.sh" --no-use && ${order}`);

function updateNode() {
  writeFileSync('.nvmrc', `${nvm('nvm version-remote --lts').replace(/^v/, '')}\n`);
}

function updatePython() {
  const line = readFileSync('.python-version', 'utf8').trim().split('.').slice(0, 2).join('.');
  const listed = ask('uv', 'python', 'list', line, '--only-downloads', '--output-format', 'json');
  const [newest] = JSON.parse(listed);
  if (newest) writeFileSync('.python-version', `${newest.version}\n`);
}

function updatePackages() {
  run('pnpm', 'self-update');
  run('pnpm', 'update', '--recursive', '--latest');
}

function updateActions() {
  const pins = new Map();
  const pinOf = (action) => {
    const tag = ask('gh', 'api', `repos/${action}/releases/latest`, '--jq', '.tag_name');
    const commit = ask('gh', 'api', `repos/${action}/commits/${tag}`, '--jq', '.sha');
    return `${action}@${commit} # ${tag}`;
  };
  for (const file of globSync('.github/workflows/*.yml')) {
    const text = readFileSync(file, 'utf8').replace(
      /([\w-]+\/[\w-]+)@[0-9a-f]{40} # \S+/g,
      (_, action) => {
        if (!pins.has(action)) pins.set(action, pinOf(action));
        return pins.get(action);
      }
    );
    writeFileSync(file, text);
  }
}

updateNode();
updatePython();
updatePackages();
updateActions();
console.log(
  'Every version is the newest one. make setup check says if they work; commit them alone.'
);
