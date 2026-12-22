'use strict';

const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const vendorDir = path.join(rootDir, 'src', 'renderer', 'vendor');
const fontsDir = path.join(vendorDir, 'fonts');

fs.mkdirSync(fontsDir, { recursive: true });

const copies = [
  {
    src: path.join(rootDir, 'node_modules', 'bootstrap', 'dist', 'css', 'bootstrap.min.css'),
    dest: path.join(vendorDir, 'bootstrap.min.css')
  },
  {
    src: path.join(rootDir, 'node_modules', 'bootstrap', 'dist', 'js', 'bootstrap.bundle.min.js'),
    dest: path.join(vendorDir, 'bootstrap.bundle.min.js')
  },
  {
    src: path.join(rootDir, 'node_modules', 'bootstrap-icons', 'font', 'bootstrap-icons.min.css'),
    dest: path.join(vendorDir, 'bootstrap-icons.min.css')
  },
  {
    src: path.join(rootDir, 'node_modules', 'bootstrap-icons', 'font', 'fonts', 'bootstrap-icons.woff2'),
    dest: path.join(fontsDir, 'bootstrap-icons.woff2')
  },
  {
    src: path.join(rootDir, 'node_modules', 'bootstrap-icons', 'font', 'fonts', 'bootstrap-icons.woff'),
    dest: path.join(fontsDir, 'bootstrap-icons.woff')
  }
];

let copied = 0;
for (const item of copies) {
  if (!fs.existsSync(item.src)) {
    console.warn(`[copy-vendor] Missing source file: ${item.src}`);
    continue;
  }
  fs.copyFileSync(item.src, item.dest);
  copied += 1;
}

console.log(`[copy-vendor] Bundled ${copied}/${copies.length} local vendor assets into src/renderer/vendor/`);
