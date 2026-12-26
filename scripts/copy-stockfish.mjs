import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const stockfishDir = path.join(rootDir, 'node_modules', 'stockfish');
const outDir = path.join(rootDir, 'public', 'stockfish');

function walkFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function main() {
  if (!fs.existsSync(stockfishDir)) {
    console.warn('[copy-stockfish] node_modules/stockfish not found yet, skipping.');
    return;
  }

  const allFiles = walkFiles(stockfishDir);
  const jsFiles = allFiles.filter((f) => f.endsWith('.js') && path.basename(f).startsWith('stockfish'));
  const wasmFiles = allFiles.filter((f) => f.endsWith('.wasm'));

  // Prefer lite single-threaded WASM build (fast load, no COOP/COEP headers needed)
  const score = (filePath) => {
    const base = path.basename(filePath).toLowerCase();
    let s = 0;
    if (base.includes('single')) s += 100;
    if (base.includes('lite')) s += 50;
    if (base.includes('wasm')) s += 20;
    if (base.includes('asm')) s -= 30;
    if (base.includes('nnue')) s += 5;
    if (base.includes('part')) s -= 200;
    if (base === 'stockfish.js') s += 1;
    // Prefer files matching a sibling .wasm
    const expectedWasm = filePath.replace(/\.js$/i, '.wasm');
    if (fs.existsSync(expectedWasm)) s += 80;
    return s;
  };

  jsFiles.sort((a, b) => score(b) - score(a));

  const chosenJs = jsFiles[0];
  if (!chosenJs) {
    console.error('[copy-stockfish] No suitable stockfish JS file found in', stockfishDir);
    console.error('Available files:', allFiles.map((f) => path.relative(stockfishDir, f)));
    return;
  }

  fs.mkdirSync(outDir, { recursive: true });
  // Clear old assets
  for (const existing of fs.readdirSync(outDir)) {
    fs.rmSync(path.join(outDir, existing), { recursive: true, force: true });
  }

  const chosenBase = path.basename(chosenJs);
  const stem = chosenBase.replace(/\.js$/i, '');
  const chosenDir = path.dirname(chosenJs);

  // Copy the chosen JS loader
  fs.copyFileSync(chosenJs, path.join(outDir, chosenBase));

  // Copy matching WASM file(s) (handles both exact stem.wasm and split parts stem-part*.wasm)
  const matchingWasms = wasmFiles.filter((w) => {
    const wb = path.basename(w);
    return (
      path.dirname(w) === chosenDir &&
      (wb === `${stem}.wasm` || wb.startsWith(`${stem}-part`) || wb.startsWith(stem))
    );
  });

  const copiedFiles = [chosenBase];
  if (matchingWasms.length > 0) {
    for (const w of matchingWasms) {
      const wb = path.basename(w);
      fs.copyFileSync(w, path.join(outDir, wb));
      copiedFiles.push(wb);
    }
  } else if (wasmFiles.length > 0) {
    // Fallback: copy any single-threaded wasm from same directory
    const fallbackWasm = wasmFiles.find((w) => path.basename(w).includes('single')) || wasmFiles[0];
    const wb = path.basename(fallbackWasm);
    fs.copyFileSync(fallbackWasm, path.join(outDir, wb));
    copiedFiles.push(wb);
  }

  const config = {
    workerScript: `/stockfish/${chosenBase}`,
    files: copiedFiles,
    copiedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(outDir, 'engine-config.json'), JSON.stringify(config, null, 2));
  console.log('[copy-stockfish] Copied Stockfish assets to public/stockfish:', copiedFiles);
}

main();
