'use strict';

const { isFirstUpper } = require('metautil');

const { TYPES } = require('./types.js');
const { Preprocessor } = require('./preprocessor.js');
const { SchemaMetadata, ValidationResult } = require('./metadata.js');
const { checkEmpty, formatters, isRecord } = require('./util.js');
const { Struct } = require('./struct.js');
const { toInterface } = require('./interface.js');

class Schema extends SchemaMetadata {
  #validator;

  static from(source, namespaces) {
    return new Schema('', source, namespaces);
  }

  static extractSchema(def) {
    if (def instanceof Schema) return def;
    if (def?.schema instanceof Schema) return def.schema;
    return null;
  }

  constructor(name, raw, namespaces = []) {
    if (raw instanceof Schema) return raw;
    super();
    this.name = name;
    this.namespaces = new Set(namespaces);
    const preprocessor = new Preprocessor(this);
    const { Type, defs, kindMeta } = preprocessor.parse(raw);
    this.required = defs.required ?? true;
    this.nullable = formatters.nullable(defs.nullable);
    const validate = formatters.validate(defs.validate);
    if (Type.type !== 'schema') {
      this.kind = Type.kind;
      this.#validator = new Type(defs, preprocessor);
    } else if (defs.schema instanceof Schema) {
      this.#validator = defs.schema;
      if (validate) this.options.validate = validate;
    } else {
      if (!isRecord(defs.schema)) {
        throw new TypeError('Expected a schema definition');
      }
      const fields = this.extractMetadata(defs.schema);
      if (validate) this.options.validate = validate;
      if (kindMeta) Object.assign(fields, this.updateFromKind(kindMeta));
      this.#validator = new Struct(fields, preprocessor);
    }
  }

  get fields() {
    const validator = this.#validator;
    if (validator instanceof Struct || validator instanceof Schema) {
      return validator.fields;
    }
    return validator;
  }

  get types() {
    const { namespaces } = this;
    if (namespaces.size === 0) return TYPES;
    if (namespaces.size === 1) return namespaces.values().next().value.types;
    const types = Object.assign(Object.create(null), TYPES);
    // Resolve explicit types in the same order as entity references.
    for (const ns of namespaces) {
      for (const name of Object.keys(ns.types)) {
        if (types[name] === TYPES[name]) types[name] = ns.types[name];
      }
    }
    return Object.freeze(types);
  }

  checkConsistency() {
    const warn = [];
    const { name, references, types } = this;
    for (const ref of references) {
      if (isFirstUpper(ref)) {
        const entity = this.findReference(ref);
        if (!entity) {
          warn.push(`Warning: "${ref}" referenced by "${name}" is not found`);
        }
      } else if (!types[ref]) {
        warn.push(`Warning: type "${ref}" is not found in "${name}"`);
      }
    }
    return warn;
  }

  findReference(name) {
    for (const ns of this.namespaces) {
      const entity = ns.entities.get(name);
      if (entity) return entity;
    }
    return null;
  }

  check(source, path = this.name, result = new ValidationResult()) {
    if (source === undefined || source === null) {
      const checked = checkEmpty(this, source, path, result);
      if (checked) return checked;
    }
    const isWrapper = this.#validator instanceof Schema;
    if (this.options.validate && (isWrapper || isRecord(source))) {
      this.validate(source, path, result);
    }
    if (this.relations.size && this.#validator instanceof Struct) {
      return result.visit(this.#validator, source, path);
    }
    return this.#validator.check(source, path, result);
  }

  toInterface(name = this.name || 'Schema') {
    if (
      this.required &&
      this.nullable === undefined &&
      this.#validator instanceof Schema
    ) {
      return this.#validator.toInterface(name);
    }
    return toInterface(name, this.fields, this);
  }

  attach(...namespaces) {
    for (const ns of namespaces) this.namespaces.add(ns);
    return this;
  }

  detach(...namespaces) {
    for (const ns of namespaces) this.namespaces.delete(ns);
    return this;
  }

  toString() {
    return JSON.stringify(this.fields);
  }

  toJSON() {
    return this.fields;
  }
}

module.exports = { Schema };
