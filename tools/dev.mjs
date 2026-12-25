// Runs the Worker and the pages together, and stops both when either ends.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
mkdirSync('dist', { recursive: true }); // the Worker won't start without the folder of built pages, even if it is empty
const run = (args) => spawn(process.execPath, args, { stdio: 'inherit' });
const both = [
  run(['node_modules/wrangler/bin/wrangler.js', 'dev', '--port', '8787', '--test-scheduled']),
  run(['node_modules/vite/bin/vite.js', '--host', 'localhost', '--port', '5173', '--strictPort']),
];
const stop = () => {
  for (const child of both) child.kill();
};
for (const child of both)
  child.on('exit', (code) => {
    stop();
    process.exit(code ?? 0);
  });
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
