'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('metarhia-build');
const api = require('../dist.js');

const root = path.join(__dirname, '..');
const filename = 'metaschema.mjs';

const browserBundle = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metaschema-build-'));
  try {
    for (const file of ['lib', 'build.json', 'package.json']) {
      fs.cpSync(path.join(root, file), path.join(dir, file), {
        recursive: true,
      });
    }
    build(dir);
    // The builder exports internal helpers and groups the public constants.
    // Use the same public names as the CommonJS browser entry.
    const code = fs.readFileSync(path.join(dir, filename), 'utf8');
    const start = code.lastIndexOf('\nexport {');
    if (start < 0) throw new Error('Browser bundle has no exports');
    const names = Object.keys(api).join(',\n  ');
    return `${code.slice(0, start)}\nexport {\n  ${names},\n};\n`;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

if (require.main === module) {
  fs.writeFileSync(path.join(root, filename), browserBundle());
}

module.exports = { browserBundle };
