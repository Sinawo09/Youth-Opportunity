const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..');
const outputDirectory = path.join(projectRoot, 'dist');
const requiredDirectories = ['admin', 'staff', 'css', 'images', 'js', 'data'];

function requireSource(pathToSource, description) {
  if (!fs.existsSync(pathToSource)) {
    throw new Error(`Missing ${description}: ${pathToSource}`);
  }
}

function normalizeApiBase(value) {
  const configuredValue = value.trim();
  if (!configuredValue) return '';

  const candidate = /^https?:\/\//i.test(configuredValue)
    ? configuredValue
    : `https://${configuredValue}`;
  const url = new URL(candidate);
  const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocalHost)) {
    throw new Error('YOP_API_BASE_URL must use HTTPS outside localhost.');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('YOP_API_BASE_URL must be a public base URL without credentials, query, or fragment.');
  }

  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

fs.rmSync(outputDirectory, { recursive: true, force: true });
fs.mkdirSync(outputDirectory, { recursive: true });

const rootEntries = fs.readdirSync(projectRoot, { withFileTypes: true });
const htmlEntries = rootEntries.filter((entry) => entry.isFile() && entry.name.endsWith('.html'));
if (!htmlEntries.length) {
  throw new Error(`No HTML files found in ${projectRoot}.`);
}

for (const entry of htmlEntries) {
  if (entry.isFile() && entry.name.endsWith('.html')) {
    fs.copyFileSync(path.join(projectRoot, entry.name), path.join(outputDirectory, entry.name));
  }
}

for (const directory of requiredDirectories) {
  const source = path.join(projectRoot, directory);
  requireSource(source, `required asset directory "${directory}"`);
  fs.cpSync(source, path.join(outputDirectory, directory), { recursive: true });
}

const configPath = path.join(outputDirectory, 'js', 'config.js');
requireSource(configPath, 'built frontend configuration');
const config = fs.readFileSync(configPath, 'utf8');
const apiBase = normalizeApiBase(process.env.YOP_API_BASE_URL || '');
const configWithApiBase = config.replace(
  /^window\.YOP_API_BASE_URL = window\.YOP_API_BASE_URL \|\|.*;$/m,
  `window.YOP_API_BASE_URL = window.YOP_API_BASE_URL || ${JSON.stringify(apiBase)};`
);

if (configWithApiBase === config) {
  throw new Error('Could not inject YOP_API_BASE_URL into the built frontend.');
}

fs.writeFileSync(configPath, configWithApiBase);
console.log(`Built static frontend in dist${apiBase ? ` with API ${apiBase}` : ''}.`);