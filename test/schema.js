'use strict';

const { test } = require('node:test');
const assert = require('node:assert');

const { Schema, Model } = require('../metaschema.js');

test('Schema: constructor', () => {
  const definition = { field1: 'string' };
  const schema = new Schema('StructName', definition);
  assert.strictEqual(schema.name, 'StructName');
  assert.strictEqual(schema.kind, 'struct');
  assert.strictEqual(schema.scope, 'local');
  assert.strictEqual(schema.store, 'memory');
  assert.strictEqual(schema.allow, 'write');
  assert.strictEqual(typeof schema.fields, 'object');
  assert.strictEqual(typeof schema.indexes, 'object');
  assert.strictEqual(schema.options.validate, null);
  assert.strictEqual(schema.options.format, null);
  assert.strictEqual(schema.options.parse, null);
  assert.strictEqual(schema.options.serialize, null);
  assert.strictEqual(schema.fields.field1.type, 'string');
});

test('Schema: factory', () => {
  const definition = { field1: 'string' };

  const entities = new Map();
  entities.set('Person', { name: 'string' });
  const model = new Model({}, entities);

  const schema = Schema.from(definition, [model]);
  assert.strictEqual(schema.fields.field1.type, 'string');
});

test('Schema: generate ts interface', () => {
  const raw = {
    Dictionary: { scope: 'global' },
    name: { type: 'string', unique: true },
    addresses: { many: 'Address' },
  };

  const expected = `interface Company {
  name: string;
  addressesId: string[];
  companyId?: string | null | undefined;\n}`;

  const schema = new Schema('Company', raw);
  const iface = schema.toInterface();
  assert.strictEqual(iface, expected);
});

test('Schema: namespaces', () => {
  const raw = {
    name: { type: 'string', unique: true },
    addresses: { many: 'Address' },
  };

  const types = {};
  const entities = new Map();
  entities.set('Address', {
    city: 'string',
    street: 'string',
    building: 'string',
  });
  const model = new Model(types, entities);

  const schema = new Schema('Company', raw, [model]);
  assert.deepStrictEqual(schema.namespaces, new Set([model]));
  schema.detach(model);
  assert.deepStrictEqual(schema.namespaces, new Set());
  schema.attach(model);
  assert.deepStrictEqual(schema.namespaces, new Set([model]));
});

test('Schema: check with namespaces', () => {
  const raw = {
    name: { type: 'string', unique: true },
    address: 'Address',
  };

  const entities = new Map();
  entities.set('Address', {
    city: 'string',
    street: 'string',
    building: 'number',
  });
  const model = new Model({}, entities);
  const schema = new Schema('Company', raw, [model]);

  const data1 = {
    name: 'Besarabsky Market',
    address: {
      city: 'Kiev',
      street: 'Besarabskaya Square',
      building: 2,
    },
  };
  assert.strictEqual(schema.check(data1).valid, true);

  const data2 = {
    name: 'Besarabsky Market',
    address: {
      street: 'Besarabskaya Square',
      building: '2',
    },
  };
  assert.strictEqual(schema.check(data2).valid, false);
});

test('Schema: validation function', () => {
  const definition = {
    field: '?string',
    validate: (value, path) => {
      if (value.field) return true;
      if (value.throw) throw new Error(value.throw);
      return `${path}.field is required`;
    },
  };
  const schema = Schema.from(definition);

  assert.strictEqual(
    schema.check({
      field: 'abc',
    }).valid,
    true,
  );

  assert.deepStrictEqual(
    schema.check({
      field2: 'abc',
    }).errors,
    ['Field "" .field is required', 'Field "field2" is not expected'],
  );

  assert.deepStrictEqual(
    schema.check({
      throw: '42',
    }).errors,
    ['Field "" validation failed Error: 42', 'Field "throw" is not expected'],
  );
});

test('Schema: validation function simple return', () => {
  const definition = {
    field: '?string',
    validate: (value) => value.field === '42',
  };
  const schema = Schema.from(definition);

  assert.strictEqual(schema.check({ field: '42' }).valid, true);
  assert.deepStrictEqual(schema.check({ field: '43' }).errors, [
    'Field "" validation error',
  ]);
});

test('Schema: nested validation function', () => {
  const definition = {
    field: 'string',
    nested: {
      schema: {
        field: { type: 'string', required: false },
        validate: (value, path) => {
          if (value.field) return true;
          if (value.throw) throw new Error(value.throw);
          return `${path}.field is required`;
        },
      },
      required: false,
    },
  };
  const schema = Schema.from(definition);

  assert.strictEqual(
    schema.check({
      field: 'abc',
    }).valid,
    true,
  );

  assert.deepStrictEqual(
    schema.check({
      field2: 'abc',
    }).errors,
    ['Field "field" is required', 'Field "field2" is not expected'],
  );

  assert.strictEqual(
    schema.check({
      field: 'abc',
      nested: {
        field: 'abc',
      },
    }).valid,
    true,
  );

  assert.deepStrictEqual(
    schema.check({
      field: 'abc',
      nested: {
        field2: 'abc',
      },
    }).errors,
    [
      'Field "nested.field2" is not expected',
      'Field "nested" nested.field is required',
    ],
  );

  assert.deepStrictEqual(
    schema.check({
      field: 'abc',
      nested: {
        throw: '42',
      },
    }).errors,
    [
      'Field "nested.throw" is not expected',
      'Field "nested" validation failed Error: 42',
    ],
  );
});

test('Schema: calculated', () => {
  const definition = {
    filename: 'string',
    size: 'number',
    compression: {
      size: 'number',
      ratio: (file) => file.compression.size / file.size,
    },
  };
  const obj = {
    filename: 'file.ext',
    size: 54321,
    compression: {
      size: 12345,
    },
  };
  const schema = Schema.from(definition);
  assert.strictEqual(schema.check(obj).valid, true);
});

test('Schema: custom function definition', () => {
  const defs = {
    custom: () => 10,
  };
  const schema = Schema.from(defs);
  assert.strictEqual(schema.fields.custom(), 10);
  assert.strictEqual(schema.check({}).valid, true);
});

test('Schema: reserved fields permitted with Kind exept "required"', () => {
  const defs = {
    Struct: {},
    required: 'string',
    type: 'string',
    note: 'string',
  };
  const schema = Schema.from(defs);
  assert.strictEqual(
    schema.check({
      required: 'yes',
      type: 'myType',
      note: 'this is not vorbidden anymore',
    }).valid,
    true,
  );
  assert.strictEqual(
    schema.check({
      note: 'this is not vorbidden anymore',
    }).valid,
    false,
  );
});

test('Schema: custom validate on field', () => {
  const defs1 = {
    email: {
      type: 'string',
      required: true,
      length: { min: 2, max: 15 },
      validate(src) {
        if (src.indexOf('@') === -1) {
          return 'Not an Email';
        }
        const [, domain] = src.split('@');
        if (domain.length <= 2) return 'Not an Email';
        return null;
      },
    },
  };

  const schema1 = Schema.from(defs1);
  assert.deepStrictEqual(schema1.check({ email: 12345 }).errors, [
    'Field "email" not of expected type: string',
  ]);
  assert.deepStrictEqual(schema1.check({ email: 'ab' }).errors, [
    'Field "email" Not an Email',
  ]);
  assert.strictEqual(schema1.check({ email: 'asd@asd.com' }).valid, true);
  assert.deepStrictEqual(
    schema1.check({ email: 'asdasdasdasdasdasd@asd.com' }).errors,
    ['Field "email" exceeds the maximum length'],
  );
  const defs2 = {
    type: 'number',
    validate(num) {
      if (num !== 10) throw new Error('Not a ten');
    },
  };
  const defs3 = {
    type: 'number',
    validate(num) {
      if (num !== 10) return 'Not a ten';
      return null;
    },
  };
  const defs4 = {
    type: 'number',
    validate(num) {
      if (num !== 10) return ['Not', 'a', 'ten'];
      return null;
    },
  };
  const schema2 = Schema.from(defs2);
  const schema3 = Schema.from(defs3);
  const schema4 = Schema.from(defs4);
  assert.deepStrictEqual(schema2.check(12).errors, [
    'Field "" validation failed Error: Not a ten',
  ]);
  assert.deepStrictEqual(schema3.check(12).errors, ['Field "" Not a ten']);
  assert.deepStrictEqual(schema4.check(12).errors, [
    'Field "" Not',
    'Field "" a',
    'Field "" ten',
  ]);
  assert.strictEqual(schema2.check(10).valid, true);
  assert.strictEqual(schema3.check(10).valid, true);
  assert.strictEqual(schema4.check(10).valid, true);
  const defs5 = { num: { type: 'number', validate: (num) => num === 10 } };
  const schema5 = Schema.from(defs5);
  assert.strictEqual(schema5.check({ num: 12 }).valid, false);
  assert.strictEqual(schema5.check({ num: 10 }).valid, true);
});

test('Schema: with custom kind', () => {
  const defs = { Custom: {}, type: 'string' };
  const schema = Schema.from(defs);
  assert.strictEqual(schema.kind, 'custom');
  assert.strictEqual(schema.check({ type: 'type' }).valid, true);
});

test('Schema: custom kind metadata', () => {
  const defs = { Custom: { myMetadata: 'data' }, type: 'string' };
  const schema = Schema.from(defs);
  assert.deepStrictEqual(schema.custom, { myMetadata: 'data' });
});

test('Schema: with number field name', () => {
  const schema = Schema.from({
    Dynamic: {},
    field: 'string',
    1234: { type: 'number' },
  });
  assert.strictEqual(schema.kind, 'dynamic');
  assert.strictEqual(schema.check({ 1234: 42, field: 'type' }).valid, true);
});

test('Schema: toString, JSON.stringify', () => {
  const schema = Schema.from({ a: 'string' });
  assert.strictEqual(
    schema.toString(),
    '{"a":{"required":true,"type":"string"}}',
  );
  assert.strictEqual(
    JSON.stringify(schema),
    '{"a":{"required":true,"type":"string"}}',
  );
});

test('Schema: reuse a frozen definition with validation and indexes', () => {
  const def = Object.freeze({
    name: 'string',
    byName: { unique: ['name'] },
    validate: (data) => data.name !== 'reserved',
  });
  for (const schema of [Schema.from(def), Schema.from(def)]) {
    assert.strictEqual(schema.options.validate, def.validate);
    assert.strictEqual(schema.indexes.byName, def.byName);
    assert.deepStrictEqual(Object.keys(schema.fields), ['name']);
    assert.strictEqual(schema.check({ name: 'reserved' }).valid, false);
  }
});

test('Schema: namespaces are live and attachment is chainable', () => {
  const first = new Model({ code: { js: 'string' } });
  const second = new Model({ count: { js: 'number' } });
  const schema = new Schema('Item', { code: 'code' }, [first]);
  assert.strictEqual(schema.types, first.types);
  schema.namespaces.add(second);
  assert.strictEqual(schema.types.count, second.types.count);
  assert.strictEqual(schema.detach(first), schema);
  assert.deepStrictEqual(schema.checkConsistency(), [
    'Warning: type "code" is not found in "Item"',
  ]);
  assert.strictEqual(schema.attach(first).detach(second), schema);
  assert.deepStrictEqual(schema.checkConsistency(), []);
  assert.strictEqual(schema.types, first.types);
});

test('Schema: validation results are independent and preserve errors', () => {
  const schema = Schema.from({
    x: { type: 'string', validate: () => [new Error('bad'), 'Fields differ'] },
  });
  const wrongType = schema.check({ x: 1 });
  assert.deepStrictEqual(wrongType.errors, [
    'Field "x" not of expected type: string',
  ]);
  const result = schema.check({ x: 'value' });
  assert.deepStrictEqual(result.errors, [
    'Field "x" Error: bad',
    'Field "x" Fields differ',
  ]);
  assert.notStrictEqual(wrongType.errors, result.errors);
});

test('Schema: types for nested fields, aliases and collections', () => {
  const model = new Model({ quantity: { js: 'bigint' } });
  const schema = Schema.from(
    {
      amount: 'quantity',
      'display-name': 'string',
      status: { enum: ['new', 'old'] },
      location: { latitude: 'number', longitude: 'number' },
      flags: { set: 'boolean' },
      lookup: { map: { string: { array: 'bigint' } } },
      pair: ['string', '?number'],
    },
    [model],
  );
  assert.strictEqual(
    schema.toInterface('Item'),
    `interface Item {
  amount: bigint;
  "display-name": string;
  status: "new" | "old";
  location: { latitude: number; longitude: number; };
  flags: Set<boolean>;
  lookup: Map<string, Array<bigint>>;
  pair: [string, (number | null | undefined)?];
}`,
  );
  const id = Schema.from('bigint');
  assert.strictEqual(id.toInterface('Id'), 'type Id = bigint;');
  assert.strictEqual(id.toString(), JSON.stringify(id));
});

test('Schema: the first explicit definition wins across namespaces', () => {
  const first = new Model({ code: { js: 'number' } });
  const second = new Model({
    code: { js: 'string' },
    string: { metadata: { db: 'text' } },
  });
  const schema = Schema.from({ value: 'code' }, [first, second]);
  assert.strictEqual(schema.check({ value: 1 }).valid, true);
  assert.strictEqual(schema.types.string.metadata.db, 'text');
  assert.strictEqual(schema.detach(first).types.code, second.types.code);
});

test('Schema: an explicit schema can be optional at the root', () => {
  const schema = Schema.from({
    'schema?': { title: 'string' },
    validate: ({ title }) => title !== '',
  });
  assert.strictEqual(schema.check(null).valid, true);
  assert.strictEqual(schema.check({ title: 'abc' }).valid, true);
  assert.strictEqual(schema.check({ title: '' }).valid, false);
});

test('Schema: TypeScript preserves nullable fields and array items', () => {
  const schema = Schema.from({ 'tags?': { array: '?string' } });
  assert.strictEqual(
    schema.toInterface(),
    `interface Schema {
  tags?: Array<string | null | undefined> | null | undefined;
}`,
  );
  const id = Schema.from('?bigint');
  assert.strictEqual(
    id.toInterface('Id'),
    'type Id = bigint | null | undefined;',
  );
});

test('Schema: presence, undefined and null match TypeScript', () => {
  const schema = Schema.from({
    id: 'number',
    'count?': { type: 'number', nullable: false },
    price: { type: 'number', nullable: true },
    fee: { type: 'number', required: false, nullable: true },
    legacy: '?number',
  });
  const valid = { id: 1, price: null };
  assert.strictEqual(schema.check(valid).valid, true);
  for (const value of [undefined, 0, 1]) {
    const data = { ...valid, count: value, fee: value, legacy: value };
    assert.strictEqual(schema.check(data).valid, true);
  }
  const data = { ...valid, fee: null, legacy: null };
  assert.strictEqual(schema.check(data).valid, true);
  assert.deepStrictEqual(schema.check({ ...data, count: null }).errors, [
    'Field "count" must not be null',
  ]);
  assert.deepStrictEqual(schema.check({}).errors, [
    'Field "id" is required',
    'Field "price" is required',
  ]);
  for (const id of [undefined, null]) {
    assert.strictEqual(schema.check({ ...valid, id }).valid, false);
  }
  assert.strictEqual(schema.check({ id: 1, price: undefined }).valid, false);
  assert.strictEqual(
    schema.toInterface('Item'),
    `interface Item {
  id: number;
  count?: number | undefined;
  price: number | null;
  fee?: number | null | undefined;
  legacy?: number | null | undefined;
}`,
  );
});

test('Schema: nullable roots, nested schemas and collection items', () => {
  const point = Schema.from({ schema: { x: 'number' }, nullable: true });
  assert.strictEqual(point.check(null).valid, true);
  assert.strictEqual(point.check(undefined).valid, false);
  assert.strictEqual(
    point.toInterface('Point'),
    'type Point = {\n  x: number;\n} | null;',
  );
  const strict = { type: '?integer', nullable: false };
  const schema = Schema.from({
    origin: point,
    points: { array: { schema: point } },
    pair: [{ type: 'string', nullable: true }, strict],
    'option?': { schema: point, nullable: false },
  });
  const valid = { origin: null, points: [null, { x: 0 }], pair: [null] };
  assert.strictEqual(schema.check(valid).valid, true);
  const data = { ...valid, pair: [null, null], option: null };
  assert.deepStrictEqual(schema.check(data).errors, [
    'Field "pair[1]" must not be null',
    'Field "option" must not be null',
  ]);
  assert.strictEqual(
    schema.toInterface(),
    `interface Schema {
  origin: { x: number; } | null;
  points: Array<{ x: number; } | null>;
  pair: [string | null, (number | undefined)?];
  option?: { x: number; } | undefined;
}`,
  );
  const root = Schema.from(strict);
  assert.strictEqual(root.check(undefined).valid, true);
  assert.strictEqual(root.check(null).valid, false);
  assert.strictEqual(
    root.toInterface('Count'),
    'type Count = number | undefined;',
  );
  assert.throws(() => Schema.from({ type: 'number', nullable: 1 }), TypeError);
  assert.throws(
    () => Schema.from({ k: { array: 'number', nullable: 'no' } }),
    TypeError,
  );
});

test('Schema: a required wrapper over a reusable optional value', () => {
  const optional = Schema.from('?number');
  const legacy = { schema: optional, required: true };
  const strict = { ...legacy, nullable: false };
  const schema = Schema.from({ legacy, strict });
  assert.strictEqual(schema.check({ strict: 1 }).valid, false);
  for (const value of [null, undefined]) {
    assert.strictEqual(schema.check({ legacy: value, strict: 1 }).valid, true);
    assert.strictEqual(schema.check({ legacy: 1, strict: value }).valid, false);
  }
  assert.strictEqual(
    schema.toInterface(),
    `interface Schema {
  legacy: number | null | undefined;
  strict: number;
}`,
  );
  assert.strictEqual(
    Schema.from(legacy).toInterface('Maybe'),
    'type Maybe = number | null | undefined;',
  );
  assert.strictEqual(
    Schema.from(strict).toInterface('Count'),
    'type Count = number;',
  );
});

test('Schema: explicit nullability also controls enum values', () => {
  const choices = Schema.from({ enum: [0, null, undefined] });
  const legacy = choices.toInterface('Option');
  assert.strictEqual(legacy, 'type Option = 0 | null | undefined;');
  const strict = Schema.from({ schema: choices, nullable: false });
  assert.strictEqual(strict.toInterface('Option'), 'type Option = 0;');
  for (const value of [null, undefined]) {
    assert.strictEqual(choices.check(value).valid, true);
    assert.strictEqual(strict.check(value).valid, false);
  }
});

test('Schema: validate option must be a function', () => {
  const expected = {
    name: 'TypeError',
    message: 'Expected a function for validate',
  };
  const nested = Schema.from({ name: 'string' });
  for (const validate of ['x', 1, true, false, {}]) {
    const definitions = [
      { type: 'string', validate },
      { array: 'string', validate },
      { schema: { name: 'string' }, validate },
      { schema: nested, validate },
    ];
    for (const definition of definitions) {
      assert.throws(() => Schema.from(definition), expected);
      assert.throws(() => Schema.from({ field: definition }), expected);
    }
  }
  const optional = Schema.from({ type: 'string', validate: undefined });
  assert.strictEqual(optional.check('value').valid, true);
  const record = Schema.from({ name: 'string', validate: 'string' });
  assert.strictEqual(record.check({ name: 'a', validate: 'b' }).valid, true);
});

test('Schema: validator of a root wrapper over another schema', () => {
  const validate = (value) => (value === 'bad' ? 'is rejected' : null);
  const text = Schema.from({ schema: Schema.from('string'), validate });
  assert.strictEqual(text.check('good').valid, true);
  assert.deepStrictEqual(text.check('bad', 'text').errors, [
    'Field "text" is rejected',
  ]);

  const inner = Schema.from({ name: 'string', validate: () => 'inner' });
  const outer = Schema.from({ schema: inner, validate: () => 'outer' });
  const { errors } = outer.check({ name: 'a' }, 'user');
  assert.deepStrictEqual(errors, ['Field "user" outer', 'Field "user" inner']);
  assert.strictEqual(inner.check({ name: 'a' }).errors.length, 1);
});
