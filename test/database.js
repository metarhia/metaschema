'use strict';

const { test } = require('node:test');
const assert = require('node:assert');

const { Schema } = require('../metaschema.js');

test('Database: schema Registry', () => {
  const raw = {
    Registry: {},

    name: { type: 'string', unique: true },
    street: 'string',
    building: 'string',
    apartment: 'string',
    location: {
      country: 'Country',
    },
    persons: { many: 'Person' },

    naturalKey: { primary: ['street', 'building', 'apartment'] },
    altKey: { unique: ['name', 'street'] },
  };

  const expected = {
    kind: 'registry',
    scope: 'application',
    store: 'persistent',
    allow: 'write',
    parent: '',
    indexes: ['persons', 'naturalKey', 'altKey'],
    references: new Set(['string', 'Country', 'schema', 'Person']),
    relations: new Set([
      { to: 'Country', type: 'many-to-one' },
      { to: 'Person', type: 'one-to-many' },
    ]),
    fields: [
      'name',
      'street',
      'building',
      'apartment',
      'location',
      'persons',
      'addressId',
    ],
    name: 'Address',
  };

  const entity = new Schema('Address', raw);
  assert.strictEqual(entity.name, expected.name);
  assert.strictEqual(entity.kind, expected.kind);
  assert.strictEqual(entity.scope, expected.scope);
  assert.strictEqual(entity.store, expected.store);
  assert.strictEqual(entity.allow, expected.allow);
  assert.strictEqual(entity.parent, expected.parent);
  assert.deepStrictEqual(Object.keys(entity.fields), expected.fields);
  assert.deepStrictEqual(Object.keys(entity.indexes), expected.indexes);
  assert.deepStrictEqual(entity.references, expected.references);
  assert.deepStrictEqual(entity.relations, expected.relations);

  const warn = entity.checkConsistency();
  const countryWarning =
    'Warning: "Country" referenced by "Address" is not found';
  const personWarning =
    'Warning: "Person" referenced by "Address" is not found';
  const expectedWarnings = [countryWarning, personWarning];
  assert.deepStrictEqual(warn, expectedWarnings);
});
