import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const srcWasm = path.join(rootDir, 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
const publicDir = path.join(rootDir, 'public');
const destWasm = path.join(publicDir, 'sql-wasm.wasm');

if (fs.existsSync(srcWasm)) {
  fs.mkdirSync(publicDir, { recursive: true });
  fs.copyFileSync(srcWasm, destWasm);
  console.log('[copy-wasm] Copied sql-wasm.wasm to public/sql-wasm.wasm');
} else {
  console.warn('[copy-wasm] sql-wasm.wasm not found yet at', srcWasm);
}
