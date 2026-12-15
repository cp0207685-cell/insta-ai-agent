#!/usr/bin/env node
/**
 * Custom-named initialization/boot script for bot-hosting.net style environments.
 * - Loads runtime.env (custom config name) instead of .env
 * - Ensures package.json exists by copying deps.manifest.json when needed
 * - Installs dependencies when node_modules is missing
 * - Runs DB migrations
 * - Starts the app entry (app.core.mjs)
 *
 * Start command to use on host: node boot.launch.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
process.chdir(__dirname);

function log(msg) { console.log(`[boot] ${msg}`); }
function warn(msg) { console.warn(`[boot] ${msg}`); }

function loadEnvFile(file) {
  const p = path.join(__dirname, file);
  if (!fs.existsSync(p)) return false;
  const raw = fs.readFileSync(p, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    let val = trimmed.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val; // don't override real host env
  }
  return true;
}

// 1) Load config (custom name). Fall back to .env if present.
const loadedRuntime = loadEnvFile('runtime.env');
const loadedDotEnv = loadEnvFile('.env');
if (loadedRuntime) log('loaded runtime.env');
else if (loadedDotEnv) log('loaded .env');
else warn('no runtime.env/.env found; relying on host environment variables');

if (!process.env.NODE_ENV) process.env.NODE_ENV = 'production';

// 2) Ensure package.json exists for npm tooling (some hosts require it).
const pkgPath = path.join(__dirname, 'package.json');
const manifestPath = path.join(__dirname, 'deps.manifest.json');
if (!fs.existsSync(pkgPath) && fs.existsSync(manifestPath)) {
  fs.copyFileSync(manifestPath, pkgPath);
  log('created package.json from deps.manifest.json');
}

// 3) Install dependencies if missing.
const nodeModules = path.join(__dirname, 'node_modules');
function hasPkg(pkg) {
  return fs.existsSync(path.join(nodeModules, pkg, 'package.json'));
}
const needsInstall = !fs.existsSync(nodeModules) || !hasPkg('express') || !hasPkg('pg');
if (needsInstall) {
  log('installing dependencies (npm install)...');
  const r = spawnSync('npm', ['install', '--omit=dev'], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) {
    console.error('[boot] npm install failed');
    process.exit(r.status || 1);
  }
} else {
  log('dependencies present');
}

// 4) Run migrations (safe to re-run).
log('running DB migrations...');
const mig = spawnSync(process.execPath, ['src/utils/migrate.js'], { stdio: 'inherit', env: process.env });
if (mig.status !== 0) {
  console.error('[boot] migration failed (check DATABASE_URL / DB access)');
  process.exit(mig.status || 1);
}

// 5) Start app.
log('starting app.core.mjs ...');
await import('./app.core.mjs');
