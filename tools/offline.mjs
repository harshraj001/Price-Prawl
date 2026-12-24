// Runs last in the build. Tells the service worker which files make up this version, so the site opens without a connection.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';

const FILE = 'dist/sw.js',
  BLANK = "const VERSION = 'dev',\n  BUILT = [];";
// The cat and the city are kept as they are used. Everything else is small
const built = (await readdir('dist/assets')).filter((name) => /\.(js|css)$/.test(name)).sort(),
  page = await readFile('dist/index.html'),
  version = createHash('sha256').update(page).update(built.join()).digest('hex').slice(0, 10),
  script = await readFile(FILE, 'utf8');
if (!script.includes(BLANK)) throw new Error(`${FILE} has no place for the list of files`);
await writeFile(
  FILE,
  script.replace(
    BLANK,
    `const VERSION = '${version}',\n  BUILT = ${JSON.stringify(built.map((name) => `/assets/${name}`))};`,
  ),
);
console.log(`Version ${version} keeps ${built.length} files for offline use`);
