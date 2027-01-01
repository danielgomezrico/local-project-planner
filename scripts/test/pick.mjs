const escaped = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function pick(only, files) {
  const wanted = only.trim();
  if (!wanted) return [];
  const named = files.filter((file) => file.includes(wanted));
  return named.length ? named : ['-t', escaped(wanted)];
}

export function verdict({ only, exitCode, passed, failed }) {
  if (failed || (exitCode && passed))
    return { code: 1, line: `${failed || 'Some'} tests are red.` };
  if (!passed) {
    const what = only ? `No test has the file or the name "${only}".` : 'No test ran.';
    return { code: 1, line: what };
  }
  return { code: 0, line: `${passed} tests pass.` };
}
