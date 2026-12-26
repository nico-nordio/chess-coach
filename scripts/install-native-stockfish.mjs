import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const enginesDir = path.join(rootDir, 'engines');
const infoPath = path.join(enginesDir, 'engine-info.json');

const FALLBACK_ZIP_URL =
  'https://github.com/official-stockfish/Stockfish/releases/download/sf_19/stockfish-windows-x86-64-universal.zip';

function findExe(dir) {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = findExe(full);
      if (nested) return nested;
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.exe') && entry.name.toLowerCase().includes('stockfish')) {
      return full;
    }
  }
  return null;
}

async function resolveDownloadUrl() {
  try {
    const res = await fetch('https://api.github.com/repos/official-stockfish/Stockfish/releases/latest', {
      headers: { 'User-Agent': 'ChessCoach360-Installer/1.0' },
    });
    if (!res.ok) return { url: FALLBACK_ZIP_URL, tag: 'sf_19' };
    const rel = await res.json();
    const assets = Array.isArray(rel.assets) ? rel.assets : [];
    const arch = process.arch === 'arm64' ? 'arm64' : 'x86-64';
    const picked =
      assets.find((a) => a.name.toLowerCase().includes(`windows-${arch}`) && a.name.endsWith('.zip')) ||
      assets.find((a) => a.name.toLowerCase().includes('windows-x86-64-universal.zip')) ||
      assets.find((a) => a.name.toLowerCase().includes('windows') && a.name.endsWith('.zip'));
    if (picked?.browser_download_url) {
      return { url: picked.browser_download_url, tag: rel.tag_name || 'latest' };
    }
  } catch (err) {
    console.warn('[install-stockfish] GitHub API fallback:', err.message);
  }
  return { url: FALLBACK_ZIP_URL, tag: 'sf_19' };
}

async function main() {
  fs.mkdirSync(enginesDir, { recursive: true });

  const existingExe = findExe(enginesDir);
  if (existingExe) {
    console.log('[install-stockfish] Native Stockfish already installed at:', existingExe);
    if (!fs.existsSync(infoPath)) {
      fs.writeFileSync(
        infoPath,
        JSON.stringify({ exePath: existingExe, version: 'installed', installedAt: new Date().toISOString() }, null, 2)
      );
    }
    return;
  }

  const { url, tag } = await resolveDownloadUrl();
  console.log(`[install-stockfish] Downloading ${tag} from ${url} ...`);

  const zipPath = path.join(enginesDir, 'stockfish.zip');
  const res = await fetch(url, { headers: { 'User-Agent': 'ChessCoach360-Installer/1.0' } });
  if (!res.ok) {
    throw new Error(`Download failed (${res.status}): ${url}`);
  }
  const arrayBuf = await res.arrayBuffer();
  fs.writeFileSync(zipPath, Buffer.from(arrayBuf));
  console.log(`[install-stockfish] Downloaded ${(arrayBuf.byteLength / (1024 * 1024)).toFixed(1)} MB. Extracting...`);

  // Use PowerShell Expand-Archive cleanly on Windows
  const psCmd = `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${enginesDir.replace(/'/g, "''")}' -Force`;
  execFileSync('powershell.exe', ['-NoProfile', '-Command', psCmd], { stdio: 'inherit' });

  // Clean up zip archive
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);

  const exePath = findExe(enginesDir);
  if (!exePath) {
    throw new Error('Stockfish .exe not found after extraction!');
  }

  const info = {
    exePath,
    version: tag,
    name: `Stockfish ${String(tag).replace(/^sf_/i, '')} Nativo`,
    installedAt: new Date().toISOString(),
  };
  fs.writeFileSync(infoPath, JSON.stringify(info, null, 2));
  console.log('[install-stockfish] Installed successfully:', info);
}

main().catch((err) => {
  console.error('[install-stockfish] ERROR:', err.message);
  process.exit(1);
});
