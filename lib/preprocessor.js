'use strict';

const { isFirstUpper, toLowerCamel, firstKey } = require('metautil');

const { AbstractType } = require('./prototypes/abstract.js');
const { formatters } = require('./util.js');

class Preprocessor {
  constructor(root) {
    this.root = root;
    this.types = root.types;
  }

  create(source) {
    // Projections rebind the compiled type and its references to a new root.
    if (source instanceof AbstractType) {
      const Type = source.constructor;
      return new Type(source, this);
    }
    const { Type, defs } = this.parse(source);
    return new Type(defs, this);
  }

  parse(source) {
    const { types, root } = this;
    if (typeof source === 'string') return this.namedType(source);
    if (Array.isArray(source)) {
      return { Type: types.tuple, defs: { value: source } };
    }
    if (!source || typeof source !== 'object') {
      throw new TypeError(`Invalid definition: "${String(source)}"`);
    }
    const schema = root.constructor.extractSchema(source);
    if (schema) {
      root.updateFromSchema(schema);
      const wrapper = schema === source ? { schema } : source;
      const { required, nullable } = schema;
      const defs =
        nullable === undefined ? wrapper : { required, nullable, ...wrapper };
      return { Type: types.schema, defs };
    }
    const first = firstKey(source);
    if (isFirstUpper(first)) {
      const { [first]: meta, ...fields } = source;
      const kind = toLowerCamel(first);
      return {
        Type: types.schema,
        defs: { schema: fields },
        kindMeta: { kind, meta, root },
      };
    }
    if (typeof source.type === 'string') {
      return this.namedType(source.type, source);
    }
    if (first) {
      const { field: type, required } = formatters.key(first, source.required);
      // Adding a named scalar must not reserve an existing record field.
      if (Object.hasOwn(types, type) && !types[type].prototype.namedOnly) {
        const { [first]: def, ...rest } = source;
        const defs = { ...rest, type, [type]: def, required };
        return { Type: types[type], defs };
      }
    }
    return { Type: types.schema, defs: { schema: source } };
  }

  namedType(name, source) {
    const { types } = this;
    const { type, required } = formatters.type(name, source?.required);
    if (isFirstUpper(type)) {
      return {
        Type: types.reference,
        defs: { ...source, one: type, required },
      };
    }
    if (!Object.hasOwn(types, type)) throw new Error(`Unknown type ${type}`);
    const defs = source ? { ...source, required } : { required };
    return { Type: types[type], defs };
  }
}

module.exports = { Preprocessor };
