import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const server = spawn(process.execPath, [path.join(__dirname, 'index.js')], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, PORT: '3001' },
});

const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const client = spawn(process.execPath, [viteBin, '--port', '5173', '--host', '0.0.0.0'], {
  cwd: root,
  stdio: 'inherit',
});

const shutdown = () => {
  server.kill();
  client.kill();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
