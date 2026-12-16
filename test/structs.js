'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');

const { Schema } = require('../metaschema.js');

test('Structs: nested schema', () => {
  const definition = {
    field1: 'string',
    field2: {
      schema: {
        subfield1: 'number',
        subfield2: 'string',
      },
    },
  };
  const obj = {
    field1: 'value',
    field2: {
      subfield1: 500,
      subfield2: 'value',
    },
  };
  const schema = Schema.from(definition);
  assert.strictEqual(schema.check(obj).valid, true);
});

test('Structs: nested schema, lost field', () => {
  const schema = Schema.from({
    field1: 'string',
    field2: {
      subfield1: 'number',
    },
    field3: 'string',
  });

  const obj = {
    field1: 'value',
    field2: {},
  };
  assert.deepStrictEqual(schema.check(obj).errors, [
    'Field "field2.subfield1" is required',
    'Field "field3" is required',
  ]);
});

test('Structs: optional nested struct', () => {
  const definition = {
    struct: {
      schema: {
        field: 'string',
      },
      required: false,
    },
  };
  const schema = Schema.from(definition);

  const obj1 = {};
  assert.strictEqual(schema.check(obj1).valid, true);

  const obj2 = {
    struct: {
      field: 'value',
    },
  };
  assert.strictEqual(schema.check(obj2).valid, true);
});

test('Structs: optional nested struct base object', () => {
  const definition = {
    text: 'string',
    struct: {
      schema: {
        field: 'string',
      },
      required: false,
    },
  };
  const schema = Schema.from(definition);

  const obj1 = { text: 'abc' };
  assert.strictEqual(schema.check(obj1).valid, true);

  const obj2 = {
    text: 'abc',
    struct: {
      field: 'value',
    },
  };
  assert.strictEqual(schema.check(obj2).valid, true);
});

test('Structs: shorthand for optional nested struct', () => {
  const definition = {
    struct: {
      schema: {
        field: 'string',
      },
      required: false,
    },
  };
  const schema = Schema.from(definition);

  const obj1 = {};
  assert.strictEqual(schema.check(obj1).valid, true);

  const obj2 = {
    struct: {
      field: 'value',
    },
  };
  assert.strictEqual(schema.check(obj2).valid, true);
});

test('Structs: multiple optional nested struct', () => {
  const definition = {
    field: 'string',
    data: {
      nfield1: {
        schema: {
          text: 'string',
        },
        required: true,
      },
      nfield2: {
        schema: {
          text: 'string',
          caption: '?string',
        },
        required: false,
      },
    },
  };
  const schema = Schema.from(definition);

  assert.strictEqual(
    schema.check({
      field: 'abc',
      data: {
        nfield1: { text: 'abc' },
      },
    }).valid,
    true,
  );

  assert.strictEqual(
    schema.check({
      field: 'abc',
      data: {
        nfield1: { text: 'abc' },
        nfield2: { text: 'aaa' },
      },
    }).valid,
    true,
  );

  assert.strictEqual(
    schema.check({
      field: 'abc',
      data: {
        nfield1: { text: 'abc' },
        nfield2: { text: 'aaa', caption: 'caption' },
      },
    }).valid,
    true,
  );

  assert.deepStrictEqual(
    schema.check({
      field: 'abc',
      data: {
        nfield1: {},
        nfield2: { text: 'aaa', caption: 42 },
      },
    }).errors,
    [
      `Field "data.nfield1.text" is required`,
      `Field "data.nfield2.caption" not of expected type: string`,
    ],
  );
});

test('Structs: nested schemas with Schema instances', () => {
  const def = {
    name: {
      type: 'schema',
      schema: new Schema('', {
        first: { type: 'string' },
        last: { type: 'string' },
        third: { type: 'string' },
      }),
    },
    age: { type: 'number' },
    levelOne: {
      type: 'schema',
      schema: new Schema('', {
        levelTwo: {
          type: 'schema',
          schema: new Schema('', {
            levelThree: { type: 'enum', enum: [1, 2, 3] },
          }),
        },
      }),
    },
  };
  const obj = {
    name: {
      first: 'Andrew',
      last: 'John',
      third: 'John',
    },
    age: 5,
    levelOne: {
      levelTwo: {
        levelThree: 2,
      },
    },
  };
  const schema = new Schema('', def);
  assert.strictEqual(schema.check(obj).valid, true);
});

test('Struct: json type as any plain object', () => {
  const defs = { name: 'json' };
  const schema = Schema.from(defs);
  assert.strictEqual(schema.check({ name: {} }).valid, true);
  assert.strictEqual(schema.check({ name: { a: 'b' } }).valid, true);
  assert.strictEqual(schema.check({ name: [] }).valid, true);
  assert.strictEqual(schema.check({ name: null }).valid, false);
});

test('Structs: own fields, methods and inherited fields', () => {
  const schema = Schema.from({ check: 'boolean', constructor: 'string' });
  const valid = { check: true, constructor: 'A' };
  assert.strictEqual(schema.check(valid).valid, true);
  const inherited = Object.create(valid);
  assert.deepStrictEqual(schema.check(inherited).errors, [
    'Field "check" is required',
    'Field "constructor" is required',
  ]);
  assert.deepStrictEqual(schema.check({ ...valid, toString: 1 }).errors, [
    'Field "toString" is not expected',
  ]);
  assert.throws(
    () => Schema.from({ id: 'string', 'id?': 'number' }),
    /Duplicate field/,
  );
});

test('Structs: reject invalid inputs and handle an empty schema', () => {
  const schema = Schema.from({});
  assert.strictEqual(schema.check(Object.create(null)).valid, true);
  for (const data of [null, undefined, [], '', 42, new Set()]) {
    assert.deepStrictEqual(schema.check(data, 'data').errors, [
      'Field "data" expected an object',
    ]);
  }
});

test('Structs: optional nested schema with validation', () => {
  const child = Schema.from({ age: 'number', validate: ({ age }) => age > 0 });
  const parent = Schema.from({ child: { schema: child, required: false } });
  assert.strictEqual(parent.check({}).valid, true);
  assert.strictEqual(parent.check({ child: null }).valid, true);
  assert.strictEqual(parent.check({ child: { age: 2 } }).valid, true);
  assert.deepStrictEqual(parent.check({ child: { age: -1 } }).errors, [
    'Field "child" validation error',
  ]);
});

test('Structs: reject invalid nested input before custom validation', () => {
  const schema = Schema.from({
    child: { schema: { name: 'string', validate: (item) => item.name } },
  });
  assert.deepStrictEqual(schema.check({ child: null }).errors, [
    'Field "child" expected an object',
  ]);
});

test('Structs: prototype names are ordinary own fields in any realm', () => {
  const names = Object.getOwnPropertyNames(Object.prototype);
  const record = Object.create(null);
  const shape = Object.create(null);
  for (const name of names) {
    record[name] = 1;
    shape[name] = 'integer';
  }
  const schema = Schema.from({ nested: shape });
  const foreign = vm.runInNewContext('JSON.parse(json)', {
    json: JSON.stringify(record),
  });
  for (const nested of [record, foreign]) {
    assert.strictEqual(schema.check({ nested }).valid, true);
    const empty = Schema.from({ nested: {} });
    assert.deepStrictEqual(
      empty.check({ nested }).errors,
      names.map((name) => `Field "nested.${name}" is not expected`),
    );
  }
  const inherited = Object.create(record);
  assert.strictEqual(
    schema.check({ nested: inherited }).errors.length,
    names.length,
  );
  const taggedArray = Object.assign([], { [Symbol.toStringTag]: 'Object' });
  assert.strictEqual(Schema.from({}).check(taggedArray).valid, false);
});

test('Structs: nested validator is not a declared data field', () => {
  const schema = Schema.from({ child: { validate: () => true } });
  assert.deepStrictEqual(schema.check({ child: { validate: 0 } }).errors, [
    'Field "child.validate" is not expected',
  ]);
});
