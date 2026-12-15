'use strict';

const { toLowerCamel } = require('metautil');

const KIND_ENT = ['entity', 'registry', 'dictionary'];
const KIND_AUX = ['journal', 'details', 'relation', 'view'];
const KIND_STORED = [...KIND_ENT, ...KIND_AUX];
const KIND_MEMORY = ['struct', 'scalar', 'form', 'projection'];
const KIND = [...KIND_MEMORY, ...KIND_STORED];

const SCOPE = ['application', 'global', 'local'];
const STORE = ['persistent', 'memory'];
const ALLOW = ['write', 'append', 'read'];

const projection = (kind, meta, root) => {
  const { scope = 'local', store = 'memory', allow = 'write' } = meta;
  const { schema, fields } = meta;
  if (!schema || !Array.isArray(fields)) {
    throw new TypeError('Projection requires a schema and an array of fields');
  }
  const parent = schema;
  const metadata = { ...meta, kind, scope, store, allow, parent };
  const entity = root?.findReference(schema);
  if (!entity) {
    throw new Error(`Projection parent "${schema}" is not found`);
  }
  const defs = Object.create(null);
  for (const key of fields) {
    if (!Object.hasOwn(entity.fields, key)) {
      throw new Error(`Unknown projection field "${schema}.${key}"`);
    }
    defs[key] = entity.fields[key];
  }
  return { defs, metadata };
};

const kindStored = (kind, meta, root) => {
  const { scope = 'application', store = 'persistent', allow = 'write' } = meta;
  const metadata = { ...meta, kind, scope, store, allow };
  const id = root?.name ? `${toLowerCamel(root.name)}Id` : 'id';
  const defs = Object.create(null);
  defs[id] = '?string';
  return { defs, metadata };
};

const kindMemory = (kind, meta) => {
  const { scope = 'local', store = 'memory', allow = 'write' } = meta;
  const metadata = { ...meta, kind, scope, store, allow };
  const defs = Object.create(null);
  return { defs, metadata };
};

const KIND_METADATA = Object.create(null);
for (const kind of KIND_STORED) {
  KIND_METADATA[kind] = kindStored;
}
KIND_METADATA.projection = projection;

const getKindMetadata = (kind, meta = {}, root) => {
  const handler = KIND_METADATA[kind] || kindMemory;
  return handler(kind, meta, root);
};

const constants = { KIND, KIND_STORED, KIND_MEMORY, SCOPE, STORE, ALLOW };

for (const values of Object.values(constants)) Object.freeze(values);

module.exports = { constants, getKindMetadata };
