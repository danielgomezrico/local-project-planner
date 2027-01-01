import { readFileSync, writeFileSync } from 'node:fs';
import { privateNames } from './private-names.mjs';

writeFileSync(1, privateNames().clean(readFileSync(0, 'utf8')));
