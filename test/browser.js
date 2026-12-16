'use strict';

const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { pathToFileURL } = require('node:url');
const { browserBundle } = require('../scripts/build.js');
const pkg = require('../package.json');
const api = require('../dist.js');

const bundle = require.resolve('../metaschema.mjs');

test('Browser: published module matches the current sources', () => {
  assert.equal(pkg.browser['./metaschema.js'], './metaschema.mjs');
  assert.equal(pkg.browser['./metautil.js'], 'metautil/metautil.mjs');
  const code = fs.readFileSync(bundle, 'utf8');
  assert.equal(code, browserBundle(), 'Run npm run build');
  assert.doesNotMatch(code, /node:|require\(|module\.exports/u);
});

test('Browser: npm entry exposes the public browser API', async () => {
  const browser = await import('../metaschema.mjs');
  assert.deepEqual(Object.keys(browser), Object.keys(api).sort());
  for (const name of Object.keys(api)) {
    if (Array.isArray(api[name])) assert.deepEqual(browser[name], api[name]);
  }
  assert.equal(typeof require('..').loadModel, 'function');
  assert.equal(browser.loadModel, undefined);
});

test('Browser: static modules validate data and generate types', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metaschema-static-'));
  // Metautil uses the browser Web Crypto global during module loading.
  const needsCrypto = !globalThis.crypto;
  try {
    if (needsCrypto) globalThis.crypto = webcrypto;
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    const file = path.join(dir, 'metaschema.js');
    fs.copyFileSync(bundle, file);
    const util = require.resolve(pkg.browser['./metautil.js']);
    fs.copyFileSync(util, path.join(dir, 'metautil.js'));
    const { Model, Schema } = await import(pathToFileURL(file).href);
    const fields = {
      Entity: {},
      methods: { object: { string: 'callable' } },
      'timeout?': { type: 'integer', min: 0, nullable: false },
    };
    const model = new Model({}, [['Service', fields]]);
    const service = model.entities.get('Service');
    assert.ok(service instanceof Schema);
    const methods = { send() {} };
    assert.equal(service.check({ methods, timeout: 0 }).valid, true);
    assert.deepEqual(service.check({ methods, timeout: null }).errors, [
      'Field "Service.timeout" must not be null',
    ]);
    assert.equal(model.dts, new api.Model({}, [['Service', fields]]).dts);
  } finally {
    if (needsCrypto) delete globalThis.crypto;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
