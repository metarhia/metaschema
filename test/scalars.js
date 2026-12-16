'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');

const { Model, Schema } = require('../metaschema.js');

test('Scalars: kind', () => {
  const schema = Schema.from('string');
  assert.strictEqual(schema.kind, 'scalar');
});

test('Scalars: schema shorthand', () => {
  const definition = {
    field1: {
      n: { type: 'number', default: 100 },
      c: { type: 'string', shorthand: true },
    },
  };
  const schema = Schema.from(definition);

  const obj1 = { field1: 'value' };
  assert.strictEqual(schema.check(obj1).valid, false);

  const obj2 = { field1: 1 };
  assert.strictEqual(schema.check(obj2).valid, false);

  const obj3 = { field1: { n: 1, c: 'value' } };
  assert.strictEqual(schema.check(obj3).valid, true);
});

test('Scalars: schema required shorthand', () => {
  const definition1 = { name: '?string' };
  const schema1 = Schema.from(definition1);

  const definition2 = { name: { type: '?string' } };
  const schema2 = Schema.from(definition2);

  const obj1 = { name: 'value' };
  assert.strictEqual(schema1.check(obj1).valid, true);
  assert.strictEqual(schema2.check(obj1).valid, true);

  const obj2 = {};
  assert.strictEqual(schema1.check(obj2).valid, true);
  assert.strictEqual(schema2.check(obj2).valid, true);

  const obj3 = { name: 100 };
  assert.strictEqual(schema1.check(obj3).valid, false);
  assert.strictEqual(schema2.check(obj3).valid, false);
});

test('Scalars: check scalar', () => {
  const def1 = { type: 'string' };
  const schema1 = Schema.from(def1);
  assert.strictEqual(schema1.check('value').valid, true);
  assert.strictEqual(schema1.check(1917).valid, false);
  assert.strictEqual(schema1.check(true).valid, false);
  assert.strictEqual(schema1.check({}).valid, false);

  const def2 = 'string';
  const schema2 = Schema.from(def2);
  assert.strictEqual(schema2.check('value').valid, true);
  assert.strictEqual(schema2.check(1917).valid, false);
  assert.strictEqual(schema2.check(true).valid, false);
  assert.strictEqual(schema2.check({}).valid, false);
});

test('Scalars: check enum', () => {
  const definition = { field: { enum: ['uno', 'due', 'tre'] } };
  const schema = Schema.from(definition);
  assert.strictEqual(schema.check({ field: 'uno' }).valid, true);
  assert.strictEqual(schema.check({ field: 'due' }).valid, true);
  assert.strictEqual(schema.check({ field: 'tre' }).valid, true);
  assert.strictEqual(schema.check({ field: 'quatro' }).valid, false);
  assert.strictEqual(schema.check({ field: 100 }).valid, false);
  assert.strictEqual(schema.check({}).valid, false);

  const def1 = { field: { enum: ['uno', 'due', 'tre'], required: false } };
  const schema1 = Schema.from(def1);
  assert.strictEqual(schema1.check({ field: 'uno' }).valid, true);

  const def2 = { field: { enum: ['uno', 'due', 'tre'], required: false } };
  const schema2 = Schema.from(def2);
  assert.strictEqual(schema2.check({ field: 'quatro' }).valid, false);

  const def3 = { field: { enum: ['uno', 'due', 'tre'], required: false } };
  const schema3 = Schema.from(def3);
  assert.strictEqual(schema3.check({}).valid, true);

  const def4 = { field: { array: 'number', required: false } };
  const schema4 = Schema.from(def4);
  assert.strictEqual(schema4.check({ field: [1, 2, 3] }).valid, true);

  const def5 = { field: { array: 'number', required: false } };
  const schema5 = Schema.from(def5);
  assert.strictEqual(schema5.check({ field: ['uno', 2, 3] }).valid, false);

  const def6 = { field: { array: 'number', required: false } };
  const schema6 = Schema.from(def6);
  assert.strictEqual(schema6.check({}).valid, true);
});

test('Scalars: check enum value', () => {
  const def1 = { enum: ['uno', 'due', 'tre'] };
  const schema1 = Schema.from(def1);
  assert.strictEqual(schema1.check('uno').valid, true);
  assert.strictEqual(schema1.check('due').valid, true);
  assert.strictEqual(schema1.check('tre').valid, true);
  assert.strictEqual(schema1.check('quatro').valid, false);
  assert.strictEqual(schema1.check(100).valid, false);

  const def2 = { enum: ['uno', 'due', 'tre'], required: false };
  const schema2 = Schema.from(def2);
  assert.strictEqual(schema2.check('uno').valid, true);
  assert.strictEqual(schema2.check('due').valid, true);
  assert.strictEqual(schema2.check('tre').valid, true);
  assert.strictEqual(schema2.check('quatro').valid, false);
  assert.strictEqual(schema2.check(100).valid, false);
});

test('Scalars: check null value', () => {
  const def = {
    field1: { type: 'string', required: false },
    field2: 'string',
    field3: '?string',
  };
  const schema = Schema.from(def);
  const obj1 = { field1: null, field2: 'uno', field3: null };
  assert.strictEqual(schema.check(obj1).valid, true);

  const obj2 = { field1: 'due', field2: null };
  assert.strictEqual(schema.check(obj2).valid, false);
});

test('Scalars: inclusive integer bounds and invalid definitions', () => {
  const integer = Schema.from('integer');
  for (const value of [NaN, Infinity, -Infinity, 0.5, '0', 0n, null]) {
    assert.strictEqual(integer.check(value).valid, false);
  }
  for (const [min, max] of [
    [1, 10],
    [0, 0],
    [0, 65535],
    [0, 2147483647],
  ]) {
    const schema = Schema.from({ type: 'integer', min, max });
    for (const n of [min, max]) assert.strictEqual(schema.check(n).valid, true);
    for (const n of [min - 1, max + 1]) {
      assert.strictEqual(schema.check(n).valid, false);
    }
  }
  const queue = Schema.from({
    concurrency: { type: 'integer', min: 1 },
    size: { type: 'integer', min: 0 },
    offset: { type: 'integer', max: 0 },
  });
  assert.strictEqual(
    queue.check({ concurrency: 1, size: 0, offset: -1 }).valid,
    true,
  );
  assert.strictEqual(
    queue.check({ concurrency: 0, size: -1, offset: 1 }).errors.length,
    3,
  );
  for (const bounds of [
    { min: 3, max: 1 },
    { min: NaN },
    { max: Infinity },
    { min: 1.5 },
    { max: '0' },
  ]) {
    assert.throws(() => Schema.from({ type: 'integer', ...bounds }), TypeError);
  }
});

test('Scalars: callable accepts functions across realms', () => {
  const schema = Schema.from('callable');
  for (const value of [
    () => {},
    vm.runInNewContext('async () => 1'),
    class {},
  ]) {
    assert.strictEqual(schema.check(value).valid, true);
  }
  for (const value of [null, {}, { call() {} }, 'function']) {
    assert.strictEqual(schema.check(value).valid, false);
  }
  assert.strictEqual(schema.toInterface('Handler'), 'type Handler = Function;');
});

test('Scalars: reusable custom validation without a model', () => {
  const key = Object.freeze({
    type: 'scalar',
    validate: (value) => value.type === 'public' || 'expected a public key',
  });
  const schema = Schema.from({ keys: { array: key } });
  assert.strictEqual(schema.check({ keys: [{ type: 'public' }] }).valid, true);
  assert.deepStrictEqual(schema.check({ keys: [0, null] }, 'policy').errors, [
    'Field "policy.keys[0]" expected a public key',
    'Field "policy.keys[1]" expected a value',
  ]);
  assert.throws(() => Schema.from('scalar'), TypeError);
});

test('Scalars: new type names preserve record fields and model types', () => {
  for (const name of ['callable', 'integer', 'scalar']) {
    const schema = Schema.from({ [name]: 'boolean' });
    assert.strictEqual(schema.check({ [name]: false }).valid, true);
  }
  const model = new Model({
    callable: { kind: 'scalar', checkType: (value) => value === 'special' },
    integer: { js: 'string' },
  });
  const schema = Schema.from({ handler: 'callable', id: 'integer' }, [model]);
  assert.strictEqual(schema.check({ handler: 'special', id: 'a' }).valid, true);
  assert.strictEqual(schema.check({ handler: () => 0, id: 1 }).valid, false);
});
