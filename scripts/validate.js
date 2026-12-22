'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const skipDirs = new Set(['node_modules', 'dist', 'release', '.git', 'vendor', 'zips']);
const files = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!skipDirs.has(entry.name)) walk(full);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      files.push(full);
    }
  }
}

walk(path.join(rootDir, 'src'));
walk(path.join(rootDir, 'scripts'));

files.sort();
let failures = 0;

for (const file of files) {
  const rel = path.relative(rootDir, file);
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    console.log(`  OK  ${rel}`);
  } catch (err) {
    failures += 1;
    console.error(`  ERR ${rel}`);
    if (err.stderr) console.error(err.stderr.toString());
  }
}

console.log(`\nValidated ${files.length} JS files. Failures: ${failures}`);
if (failures > 0) process.exit(1);
