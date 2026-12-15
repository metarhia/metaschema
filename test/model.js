'use strict';

const { test } = require('node:test');
const assert = require('node:assert');

const { Model } = require('../metaschema.js');

const database = {
  name: 'example',
  description: 'Example database schema',
  version: 3,
  driver: 'pg',
};

const types = {
  string: { metadata: { pg: 'varchar' } },
  number: { metadata: { pg: 'integer' } },
  boolean: { metadata: { pg: 'boolean' } },
  datetime: { js: 'string', metadata: { pg: 'timestamp with time zone' } },
  text: { js: 'string', metadata: { pg: 'text' } },
  customObject: { js: 'object', metadata: { pg: 'jsonb' } },
};

test('Model: from struct', () => {
  const entities = new Map();

  entities.set('Company', {
    Dictionary: { store: 'persistent', scope: 'application' },
    name: { type: 'string', unique: true },
    addresses: { many: 'Address' },
  });

  const model = new Model(types, entities, database);

  assert.deepStrictEqual(model.database, {
    name: 'example',
    description: 'Example database schema',
    version: 3,
    driver: 'pg',
  });

  const { string, number, boolean } = model.types;
  assert.strictEqual(string.metadata.pg, types.string.metadata.pg);
  assert.strictEqual(number.metadata.pg, types.number.metadata.pg);
  assert.strictEqual(boolean.metadata.pg, types.boolean.metadata.pg);

  const { datetime, text, customObject } = model.types;
  assert.strictEqual(datetime.metadata.pg, types.datetime.metadata.pg);
  assert.strictEqual(text.metadata.pg, types.text.metadata.pg);
  assert.strictEqual(customObject.metadata.pg, types.customObject.metadata.pg);

  assert.deepStrictEqual(model.order, new Set(['Company']));

  const company = model.entities.get('Company');

  assert.strictEqual(company.name, 'Company');
  assert.strictEqual(company.kind, 'dictionary');
  assert.strictEqual(company.store, 'persistent');
  assert.strictEqual(company.scope, 'application');

  const { name } = company.fields;
  assert.strictEqual(name.type, 'string');
  assert.strictEqual(name.required, true);
  assert.strictEqual(name.unique, true);

  const warn = model.warnings[0];
  assert.strictEqual(
    warn,
    'Warning: "Address" referenced by "Company" is not found',
  );
});

test('Model: many relation Schema for validation', () => {
  const entities = new Map();

  entities.set('Company', {
    Dictionary: {},
    name: { type: 'string', unique: true },
    addresses: { many: 'Address' },
  });

  entities.set('Address', {
    Entity: {},
    city: { type: 'string', unique: true },
  });

  const model = new Model(types, entities, database);

  const company = model.entities.get('Company');

  const obj = {
    name: 'Galeere',
    addresses: [{ city: 'Berlin' }, { city: 'Kiev' }],
  };

  const obj1 = { name: 'Leere' };
  assert.strictEqual(company.check(obj).valid, true);
  assert.strictEqual(company.check(obj1).valid, false);
});

test('Model: custom types with nested schema and realtion', () => {
  const entities = new Map();
  entities.set('Identifier', { Entity: {}, creation: 'datetime' });
  entities.set('Tester', {
    Registry: {},
    access: {
      last: { type: 'datetime', default: 'now' },
      count: { type: 'number', default: 0 },
      identifiers: { many: 'Identifier' },
      id: { type: 'Identifier', required: false },
    },
  });
  const model = new Model(types, entities, database);
  const identifier = model.entities.get('Identifier');
  assert.strictEqual(
    identifier.check({ creation: Date.now().toLocaleString() }).valid,
    true,
  );
  const tester = model.entities.get('Tester');
  assert.strictEqual(
    tester.check({
      access: {
        last: Date.now().toLocaleString(),
        count: 2,
        identifiers: [
          { creation: Date.now().toLocaleString() },
          { creation: Date.now().toLocaleString() },
        ],
        id: { creation: Date.now().toLocaleString() },
      },
    }).valid,
    true,
  );
  assert.strictEqual(
    tester.check({
      access: {
        last: Date.now().toLocaleString(),
        count: 2,
      },
    }).valid,
    false,
  );
});

test('Model: custom type correct name using js type', () => {
  const entities = new Map();
  entities.set('CustomSchema', {
    Struct: {},

    data: { customObject: { string: 'string' } },
  });
  const model = new Model(types, entities, database);
  const schema = model.entities.get('CustomSchema');
  assert.strictEqual(schema.fields.data.type, 'customObject');
  assert.strictEqual(schema.check({ data: { a: 'b' } }).valid, true);
});

test('Model: nested dependency cycles and repeated preprocessing', () => {
  const definitions = new Map([
    ['Root', { team: 'Team' }],
    ['Team', { members: { many: 'Member' } }],
    ['Member', { team: 'Team', mentor: '?Member' }],
  ]);
  const model = new Model({}, definitions);
  for (let i = 0; i < 2; i++) {
    assert.deepStrictEqual([...model.order], ['Member', 'Team', 'Root']);
    assert.deepStrictEqual(model.warnings, [
      'Recursive dependency: Team -> Member -> Team',
    ]);
    model.preprocess();
  }
});

test('Model: missing targets and all invalid members have paths', () => {
  const definitions = new Map([
    ['Group', { members: { many: 'User' }, owner: 'Missing' }],
    ['User', { name: 'string' }],
  ]);
  const model = new Model({}, definitions);
  const group = model.entities.get('Group');
  const members = [{ name: 'valid' }, {}, { name: false }];
  assert.deepStrictEqual(group.check({ members, owner: {} }).errors, [
    'Field "Group.members[1].name" is required',
    'Field "Group.members[2].name" not of expected type: string',
    'Field "Group.owner" Referenced entity "Missing" is not found',
  ]);
  for (const value of ['', {}, null]) {
    const { errors } = group.check({ members: value });
    assert.strictEqual(errors[0], 'Field "Group.members" expected an array');
  }
});

test('Model: metadata is local to each model', () => {
  const left = new Model({ string: { metadata: { db: 'text' } } });
  const right = new Model({ string: { metadata: { db: 'varchar' } } });
  assert.strictEqual(left.types.string.metadata.db, 'text');
  assert.strictEqual(right.types.string.metadata.db, 'varchar');
  assert.strictEqual(new Model().types.string.metadata.db, undefined);
});

test('Model: projections keep nested types and resolve references', () => {
  const model = new Model(
    {},
    new Map([
      [
        'Summary',
        { Projection: { schema: 'Group', fields: ['info', 'users'] } },
      ],
      [
        'Group',
        {
          info: { tags: { array: 'string' } },
          users: { many: 'User' },
          secret: 'string',
        },
      ],
      ['User', { name: 'string' }],
    ]),
  );
  const summary = model.entities.get('Summary');
  const data = { info: { tags: ['test'] }, users: [{ name: 'A' }] };
  assert.strictEqual(summary.check(data).valid, true);
  assert.deepStrictEqual(
    summary.relations,
    new Set([{ to: 'User', type: 'one-to-many' }]),
  );
  summary.detach(model);
  assert.strictEqual(summary.check(data).valid, false);
  const group = model.entities.get('Group');
  assert.strictEqual(group.check({ ...data, secret: 's' }).valid, true);
});

test('Model: circular data and shared children', () => {
  const model = new Model({}, [['Tree', { children: { many: 'Tree' } }]]);
  const tree = model.entities.get('Tree');
  const leaf = { children: [] };
  const data = { children: [leaf, leaf] };
  assert.strictEqual(tree.check(data).valid, true);
  leaf.children.push(data);
  assert.deepStrictEqual(tree.check(data).errors, [
    'Field "Tree.children[0].children[0]" circular reference',
    'Field "Tree.children[1].children[0]" circular reference',
  ]);
});
