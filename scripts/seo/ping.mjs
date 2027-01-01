import { globSync } from 'node:fs';
import path from 'node:path';

const PAGE = process.env.PAGE_URL ?? 'https://danielgomezrico.github.io/local-project-planner/';
const SERVICE = process.env.INDEXNOW_URL ?? 'https://api.indexnow.org/indexnow';
const BUILD = process.env.PAGE_BUILD ?? 'packages/web/public';

function fail(message) {
  console.error(`seo_ping: ${message}. Nothing was sent`);
  process.exit(1);
}

async function read(address) {
  const response = await fetch(address, { headers: { 'Cache-Control': 'no-cache' } });
  if (!response.ok) fail(`${address} answers ${response.status}`);
  return (await response.text()).trim();
}

const [file] = globSync('*.txt', { cwd: BUILD }).filter((name) => /^[0-9a-f]{32}\.txt$/.test(name));
if (!file) fail(`${BUILD} has no key file`);
const key = path.basename(file, '.txt');
const keyLocation = new URL(file, PAGE).href;
if ((await read(keyLocation)) !== key) fail(`${keyLocation} does not hold its own name`);

const sitemap = await read(new URL('sitemap.xml', PAGE));
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, address]) => address.trim());
const foreign = urlList.filter((address) => !address.startsWith(PAGE));
if (!urlList.length) fail('the sitemap is empty');
if (foreign.length) fail(`the key does not cover ${foreign.join(', ')}`);

const response = await fetch(SERVICE, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: new URL(PAGE).host, key, keyLocation, urlList })
});
if (!response.ok) {
  console.error(`seo_ping: ${SERVICE} answers ${response.status}: ${await response.text()}`);
  process.exit(1);
}
console.log(`Sent ${urlList.length} address to IndexNow: ${response.status}`);
