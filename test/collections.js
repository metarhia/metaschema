'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');

const { Schema } = require('../metaschema.js');

test('Collections: check fields and values in short and long form', () => {
  const cases = [
    {
      short: { array: 'number' },
      long: { type: 'array', value: 'number' },
      valid: [1, 2, 3],
      invalid: ['uno', 2, 3],
    },
    {
      short: { object: { string: 'string' } },
      long: { type: 'object', key: 'string', value: 'string' },
      valid: { a: 'A', b: 'B' },
      invalid: { a: 1, b: 'B' },
    },
    {
      short: { set: 'number' },
      long: { type: 'set', value: 'number' },
      valid: new Set([1, 2, 3]),
      invalid: new Set(['uno', 2, 3]),
    },
    {
      short: { map: { string: 'string' } },
      long: { type: 'map', key: 'string', value: 'string' },
      valid: new Map(Object.entries({ a: 'A', b: 'B' })),
      invalid: new Map(Object.entries({ a: 1, b: 'B' })),
    },
  ];
  for (const { short, long, valid, invalid } of cases) {
    for (const def of [short, long]) {
      const message = JSON.stringify(def);
      const value = Schema.from(def);
      assert.strictEqual(value.check(valid).valid, true, message);
      assert.strictEqual(value.check(invalid).valid, false, message);
      const field = Schema.from({ field1: def });
      assert.strictEqual(field.check({ field1: valid }).valid, true, message);
      assert.strictEqual(
        field.check({ field1: invalid }).valid,
        false,
        message,
      );
    }
  }
});

test('Collections: multiple nested arrays', () => {
  const defs1 = {
    Entity: {},
    name: {
      first: { type: 'string' },
      last: { type: 'string' },
      third: { type: '?string' },
    },
    age: { type: 'number' },
    levelOne: {
      levelTwo: {
        levelThree: { type: 'enum', enum: [1, 2, 3] },
      },
    },
    collection: { array: { array: 'number' } },
  };

  const schema1 = Schema.from(defs1);

  const obj1 = {
    name: {
      first: 'a',
      last: 'b',
    },
    age: 5,
    levelOne: { levelTwo: { levelThree: 1 } },
    collection: [
      [1, 2, 3],
      [3, 5, 6],
    ],
  };
  assert.strictEqual(schema1.check(obj1).valid, true);

  const defs2 = {
    array: {
      name: 'string',
      age: 'number',
      nest: {
        arr1: { array: { enum: [1, 2, 3] } },
        arr2: { array: { array: { object: { string: 'string' } } } },
      },
    },
  };
  const obj2 = [
    {
      name: 'A',
      age: 5,
      nest: {
        arr1: [1, 2, 3],
        arr2: [
          [{ hello: 'world' }, { your: 'world' }],
          [{ hello: 'world' }, { your: 'world' }],
        ],
      },
    },
    {
      name: 'A',
      age: 5,
      nest: {
        arr1: [1, 2, 3],
        arr2: [
          [{ hello: 'world' }, { your: 'world' }],
          [{ hello: 'world' }, { your: 'world' }],
        ],
      },
    },
  ];
  const schema2 = Schema.from(defs2);
  assert.strictEqual(schema2.check(obj2).valid, true);

  const obj3 = [
    {
      name: 'A',
      age: 5,
      nest: {
        arr1: [1, 2, 3],
        arr2: [
          [{ hello: 'world' }, { your: 'world' }],
          [{ hello: 'world' }, { your: 'world' }],
        ],
      },
    },
    {
      name: 'A',
      age: 5,
      nest: {
        arr1: [1, 2, 3],
        arr2: [
          [{ hello: 'world' }, { your: 1 }],
          [{ hello: 'world' }, { your: 2 }],
        ],
      },
    },
  ];

  assert.deepStrictEqual(schema2.check(obj3).errors, [
    'Field "[1].nest.arr2[0][1].your" not of expected type: string',
    'Field "[1].nest.arr2[1][1].your" not of expected type: string',
  ]);
});

test('Collections: optional shorthand key', () => {
  const defs1 = { 'array?': 'string' };
  const defs2 = { 'object?': { string: 'string' } };
  const defs3 = { 'set?': 'string' };
  const defs4 = { 'map?': { string: 'string' } };

  const sch1 = Schema.from(defs1);
  const sch2 = Schema.from(defs2);
  const sch3 = Schema.from(defs3);
  const sch4 = Schema.from(defs4);

  assert.strictEqual(sch1.check([]).valid, true);
  assert.strictEqual(sch2.check({}).valid, true);
  assert.strictEqual(sch3.check(new Set()).valid, true);
  assert.strictEqual(sch4.check(new Map()).valid, true);
});

test('Collections: nested object', () => {
  const defs1 = { object: { string: { array: 'string' } } };
  const defs2 = { type: 'object', key: 'string', value: { array: 'string' } };
  const defs3 = {
    type: 'object',
    key: 'string',
    value: {
      type: 'array',
      value: {
        type: 'object',
        key: 'string',
        value: { type: 'object', key: 'string', value: { name: 'string' } },
      },
    },
  };
  const defs4 = { 'object?': { string: { array: 'string' } } };

  const sch1 = Schema.from(defs1);
  const sch2 = Schema.from(defs2);
  const sch3 = Schema.from(defs3);
  const sch4 = Schema.from(defs4);

  assert.strictEqual(sch1.check({ key: ['hello', 'there'] }).valid, true);
  assert.strictEqual(sch1.check({ key: 'hello' }).valid, false);
  assert.strictEqual(sch1.check({}).valid, true);
  assert.strictEqual(sch2.check({ key: ['hello', 'there'] }).valid, true);
  assert.strictEqual(sch2.check({ key: 'hello' }).valid, false);
  assert.strictEqual(sch2.check({}).valid, true);
  assert.strictEqual(
    sch3.check({ key: [{ key: { key: { name: 'Georg' } } }] }).valid,
    true,
  );
  assert.strictEqual(
    sch3.check({ key: [{ key: { name: 'Georg' } }] }).valid,
    false,
  );
  assert.strictEqual(sch4.check({}).valid, true);
  assert.strictEqual(sch4.fields.required, false);
});

test('Collections: required controls presence and length controls size', () => {
  const cases = [
    [{ array: 'number' }, [], [1], [1, 2]],
    [{ set: 'number' }, new Set(), new Set([1]), new Set([1, 2])],
    [{ object: { string: 'number' } }, {}, { a: 1 }, { a: 1, b: 2 }],
    [
      { map: { string: 'number' } },
      new Map(),
      new Map([['a', 1]]),
      new Map([
        ['a', 1],
        ['b', 2],
      ]),
    ],
  ];
  for (const [def, empty, one, two] of cases) {
    const required = Schema.from({ items: def });
    assert.strictEqual(required.check({}).valid, false);
    assert.strictEqual(required.check({ items: null }).valid, false);
    assert.strictEqual(required.check({ items: empty }).valid, true);
    const bounded = Schema.from({ ...def, length: [1, 1] });
    assert.strictEqual(bounded.check(empty).valid, false);
    assert.strictEqual(bounded.check(one).valid, true);
    assert.strictEqual(bounded.check(two).valid, false);
    const zero = Schema.from({ ...def, length: 0 });
    assert.strictEqual(zero.check(empty).valid, true);
    assert.strictEqual(zero.check(one).valid, false);
  }
});

test('Collections: accept native collections from other contexts', () => {
  const schema = Schema.from({
    items: { map: { string: 'number' } },
    tags: { set: 'string' },
  });
  const data = vm.runInNewContext(`({
    items: new Map([['a', 1]]),
    tags: new Set(['x']),
  })`);
  assert.strictEqual(schema.check(data).valid, true);
  const fake = { constructor: Map, [Symbol.toStringTag]: 'Map' };
  assert.strictEqual(schema.check({ ...data, items: fake }).valid, false);
  const object = Schema.from({ object: { string: 'number' } });
  for (const value of [[], new Map(), new Set(), null, new Date()]) {
    assert.strictEqual(object.check(value).valid, false);
  }
});

test('Collections: report all invalid keys and values with paths', () => {
  const schema = Schema.from({ items: { map: { number: 'string' } } });
  const items = new Map([
    ['x', 'ok'],
    [0, 42],
    [1, true],
  ]);
  assert.deepStrictEqual(schema.check({ items }).errors, [
    'Field "items.x" expected a key of type number',
    'Field "items.0" not of expected type: string',
    'Field "items.1" not of expected type: string',
  ]);
  const root = Schema.from({ object: { string: 'boolean' } });
  assert.deepStrictEqual(root.check({ ready: 1 }).errors, [
    'Field "ready" not of expected type: boolean',
  ]);
});

test('Collections: validate dictionary names and nested service limits', () => {
  const name = (key) => /^[^./]+$/.test(key) || 'invalid name';
  const timeout = {
    type: 'integer',
    min: 0,
    max: 2147483647,
    nullable: false,
  };
  const methods = {
    type: 'object',
    key: name,
    value: { 'timeout?': timeout },
  };
  const schema = new Schema('services', {
    units: { type: 'object', key: name, value: { methods } },
  });
  const check = (entries) =>
    schema.check({ units: { chat: { methods: entries } } });
  const path = 'services.units.chat.methods';
  assert.strictEqual(check({}).valid, true);
  assert.strictEqual(check({ send: { timeout: 0 } }).valid, true);
  assert.strictEqual(check({ send: {} }).valid, true);
  assert.deepStrictEqual(check([]).errors, [
    `Field "${path}" expected an object`,
  ]);
  for (const timeout of [null, 2147483648]) {
    const result = check({ send: { timeout } });
    assert.strictEqual(result.valid, false);
    assert.ok(result.errors[0].startsWith(`Field "${path}.send.timeout" `));
  }
  assert.deepStrictEqual(check({ send: { typo: 1 } }).errors, [
    `Field "${path}.send.typo" is not expected`,
  ]);
  assert.deepStrictEqual(check({ 'a.b': {}, 'x/y': {}, '': {} }).errors, [
    `Field "${path}["a.b"]" invalid name`,
    `Field "${path}.x/y" invalid name`,
    `Field "${path}[""]" invalid name`,
  ]);
});

test('Collections: count and check own dictionary keys in one pass', () => {
  const schema = Schema.from({
    type: 'object',
    key: { type: 'string', length: [1, 5] },
    value: 'callable',
    length: { min: 1, max: 2 },
  });
  const handler = () => true;
  const data = Object.create({ inherited: 1 });
  let scans = 0;
  const source = new Proxy(data, {
    ownKeys(target) {
      scans++;
      return Reflect.ownKeys(target);
    },
  });
  assert.strictEqual(schema.check(source).valid, false);
  data.read = handler;
  assert.strictEqual(schema.check(source).valid, true);
  data.write = handler;
  assert.strictEqual(schema.check(source).valid, true);
  data.list = handler;
  assert.strictEqual(schema.check(source).valid, false);
  assert.strictEqual(scans, 4);
  assert.deepStrictEqual(schema.check({ longer: handler }, 'api').errors, [
    'Field "api.longer" exceeds the maximum length',
  ]);
  assert.strictEqual(
    schema.toInterface('Api'),
    'type Api = Record<string, Function>;',
  );
});

test('Collections: declared dictionary keys across realms', () => {
  const def = { type: 'object', value: 'integer' };
  const key = { enum: ['constructor', '__proto__', 'toString'] };
  for (const rule of [key, Schema.from(key)]) {
    const schema = Schema.from({ ...def, key: rule });
    const empty = Object.create(null);
    Object.assign(empty, { ['__proto__']: 1 });
    const foreign = vm.runInNewContext('({ constructor: 1, toString: 2 })');
    assert.strictEqual(schema.check(empty).valid, true);
    assert.strictEqual(schema.check(foreign).valid, true);
    assert.strictEqual(schema.check({ unexpected: 1 }).valid, false);
  }
  for (const key of ['number', { type: 'boolean' }, { array: 'string' }]) {
    assert.throws(() => Schema.from({ ...def, key }), TypeError);
  }
});

test('Collections: validators receive paths and keep sibling errors', () => {
  const seen = [];
  const key = (name, path) => {
    seen.push(path);
    if (name === 'bad') throw new Error('invalid key');
    return true;
  };
  const value = {
    type: 'scalar',
    validate(item, path) {
      seen.push(path);
      if (item === 0) throw new Error('zero');
      return item > 0 || 'negative';
    },
  };
  const rows = { type: 'object', key, value: { array: value } };
  const schema = Schema.from({ rows });
  const data = { rows: { bad: [], ok: [0, -1] } };
  const result = schema.check(data, 'input');
  assert.deepStrictEqual(result.errors, [
    'Field "input.rows.bad" validation failed Error: invalid key',
    'Field "input.rows.ok[0]" validation failed Error: zero',
    'Field "input.rows.ok[1]" negative',
  ]);
  assert.deepStrictEqual(seen, [
    'input.rows.bad',
    'input.rows.ok',
    'input.rows.ok[0]',
    'input.rows.ok[1]',
  ]);
});
