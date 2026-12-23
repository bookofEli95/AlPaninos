// Sends the app's latest code straight to phones that have the current
// store build -- no new build, no store review:
//
//   pnpm ota "What changed"
//
// It can only carry the app's own code and pictures. A change to the native
// side (a package with iPhone/Android code, or the settings in app.json)
// needs a new build, and sending one of those would crash the app -- so
// this compares the native side with what the current build was made from
// (native.json) and stops if it's different.
//
// After a native change: raise "runtimeVersion" in app.json, run
//   node scripts/ota.mjs --record
// commit native.json, and make a new build. Phones on the older build keep
// what they have; updates from then on go to the new one.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const recordFile = path.join(root, 'native.json');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const pkg = readJson(path.join(root, 'package.json'));
const { expo } = readJson(path.join(root, 'app.json'));
const require = createRequire(path.join(root, 'package.json'));

// Where a package is installed (its package.json may not be exported).
function dirOf(name) {
  for (const base of require.resolve.paths(name) ?? []) {
    const dir = path.join(base, ...name.split('/'));
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
  }
  return null;
}

const modules = {};
const missing = [];
for (const name of Object.keys(pkg.dependencies).sort()) {
  const dir = dirOf(name);
  if (!dir) missing.push(name);
  else if (['android', 'ios', 'expo-module.config.json', 'app.plugin.js'].some((f) => fs.existsSync(path.join(dir, f)))) modules[name] = readJson(path.join(dir, 'package.json')).version;
}
if (missing.length) {
  console.error(`\nNot installed yet: ${missing.join(', ')}. Run "pnpm install" first.\n`);
  process.exit(1);
}
const { runtimeVersion, ...settings } = expo;
const config = createHash('sha256')
  .update(JSON.stringify(settings))
  .update(fs.readFileSync(path.join(root, 'app.config.js'), 'utf8').replace(/\r\n/g, '\n'))
  .digest('hex')
  .slice(0, 16);
const now = { runtimeVersion, config, modules };
const before = fs.existsSync(recordFile) ? readJson(recordFile) : null;
const changes = [];
if (before) {
  for (const name of new Set([...Object.keys(before.modules), ...Object.keys(modules)]))
    if (before.modules[name] !== modules[name]) changes.push(`${name}: ${before.modules[name] ?? 'not there'} -> ${modules[name] ?? 'removed'}`);
  if (before.config !== config) changes.push('the settings in app.json / app.config.js');
}

if (process.argv.includes('--record')) {
  if (changes.length && before.runtimeVersion === runtimeVersion) {
    console.error(`\nRaise "runtimeVersion" in app.json first (it's still "${runtimeVersion}"). Changed:\n  ${changes.join('\n  ')}\n`);
    process.exit(1);
  }
  fs.writeFileSync(recordFile, `${JSON.stringify(now, null, 2)}\n`);
  console.log(`Recorded the native side for runtime version ${runtimeVersion}.`);
  process.exit(0);
}
if (!before || changes.length || before.runtimeVersion !== runtimeVersion) {
  console.error(`\nThis change needs a new build; it can't be sent as an update.\n  ${changes.join('\n  ') || 'The runtime version changed.'}\n`);
  process.exit(1);
}
if (process.argv.includes('--check')) {
  console.log(`OK: this can go to phones on runtime version ${runtimeVersion} without a new build.`);
  process.exit(0);
}

const message = (process.argv.slice(2).join(' ') || 'App update').replace(/[^\p{L}\p{N} .,'()-]/gu, '').slice(0, 120);
const result = spawnSync('npx', ['eas-cli', 'update', '--channel', 'production', '--environment', 'production', '--message', `"${message}"`], { cwd: root, stdio: 'inherit', shell: true });
process.exit(result.status ?? 1);
