'use strict';

const { AbstractType } = require('./prototypes/abstract.js');
const { scalars } = require('./prototypes/scalars.js');
const { collections } = require('./prototypes/collections.js');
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

const checkCustomType = ({ kind, checkType, construct }) => {
  if (typeof checkType !== 'function') {
    throw new TypeError('Custom type requires a checkType function');
  }
  if (kind === 'scalar' && construct === undefined) return;
  if (typeof construct !== 'function') {
    throw new TypeError('Custom type requires a construct function');
  }
};

const typeFactory = (customTypes = {}) => {
  const entries = Object.entries(customTypes);
  if (entries.length === 0) return TYPES;
  const types = Object.assign(Object.create(null), TYPES);
  for (const pair of entries) {
    const name = pair[0];
    const value = pair[1];
    const { js, metadata, ...rest } = value;
    const builtin = Object.hasOwn(TYPES, name);
    const override =
      builtin && PROTOTYPES[name].namedOnly && (js || rest.checkType);
    const base = builtin && !override ? name : js;
    const known = Object.hasOwn(PROTOTYPES, base);
    if (!known) checkCustomType(rest);
    const proto = known ? PROTOTYPES[base] : rest;
    types[name] = createType(name, proto, metadata, base);
  }
  return Object.freeze(types);
};

module.exports = { TYPES, typeFactory };
