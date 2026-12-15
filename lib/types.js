'use strict';

const { AbstractType } = require('./prototypes/abstract.js');
const scalars = require('./prototypes/scalars.js');
const collections = require('./prototypes/collections.js');
const { reference } = require('./prototypes/reference.js');
const { schema } = require('./prototypes/schema.js');
const { tuple } = require('./prototypes/tuple.js');
const { json } = require('./prototypes/json.js');

const PROTOTYPES = {
  ...scalars,
  ...collections,
  reference,
  many: reference,
  one: reference,
  schema,
  tuple,
  json,
};

const CUSTOM_TYPE_HINT =
  'Custom type must be an object with methods "construct" and "checkType"';
const MISSING_METHODS =
  'Custom type must contain "construct" and "checkType" methods';
const NOT_FUNCTIONS = '"construct" and "checkType" must be functions';

const createType = (name, prototype, metadata, base = name) => {
  class Type extends AbstractType {
    static metadata = Object.freeze({ ...metadata });
    static type = name;
    static base = base;
    static kind = prototype.kind;
  }
  Object.assign(Type.prototype, prototype);
  return Type;
};

const createTypes = (prototypes) => {
  const types = Object.create(null);
  for (const pair of Object.entries(prototypes)) {
    const name = pair[0];
    const proto = pair[1];
    types[name] = createType(name, proto);
  }
  return types;
};

const TYPES = Object.freeze(createTypes(PROTOTYPES));

const checkCustomType = (proto) => {
  if (!proto) throw new Error(CUSTOM_TYPE_HINT);
  const { checkType, construct } = proto;
  if (!checkType || !construct) throw new Error(MISSING_METHODS);
  const checkIsFn = typeof checkType === 'function';
  const constructIsFn = typeof construct === 'function';
  if (!checkIsFn || !constructIsFn) throw new Error(NOT_FUNCTIONS);
};

const typeFactory = (customTypes = {}) => {
  const entries = Object.entries(customTypes);
  if (entries.length === 0) return TYPES;
  const types = Object.assign(Object.create(null), TYPES);
  for (const pair of entries) {
    const name = pair[0];
    const value = pair[1];
    const { js, metadata, ...rest } = value;
    const base = Object.hasOwn(TYPES, name) ? name : js;
    const proto = Object.hasOwn(PROTOTYPES, base) ? PROTOTYPES[base] : rest;
    checkCustomType(proto);
    types[name] = createType(name, proto, metadata, base);
  }
  return Object.freeze(types);
};

module.exports = { TYPES, typeFactory };
