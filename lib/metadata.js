'use strict';

const { getKindMetadata } = require('./kinds.js');

const OPTIONS = ['validate', 'parse', 'serialize', 'format'];

class ValidationResult {
  #ancestors;

  errors = [];
  valid = true;

  // Only the current branch matters. Siblings may share the same object.
  visit(validator, source, path) {
    this.#ancestors ??= new Set();
    if (this.#ancestors.has(source)) {
      return this.add('circular reference', path);
    }
    this.#ancestors.add(source);
    try {
      return validator.check(source, path, this);
    } finally {
      this.#ancestors.delete(source);
    }
  }

  add(error, path = '') {
    if (error === null || error === undefined || error === true) return this;
    if (error === this) return this;
    if (error instanceof ValidationResult) {
      for (const message of error.errors) this.errors.push(message);
    } else if (Array.isArray(error)) {
      for (const message of error) this.add(message, path);
    } else {
      const message = error === false ? 'validation error' : String(error);
      const formatted = message.startsWith('Field "');
      this.errors.push(formatted ? message : `Field "${path}" ${message}`);
    }
    this.valid = this.errors.length === 0;
    return this;
  }
}

class Options {
  constructor() {
    this.validate = null;
    this.format = null;
    this.parse = null;
    this.serialize = null;
  }

  extract(key, field) {
    const isFn = typeof field === 'function';
    const isOption = OPTIONS.includes(key) && isFn;
    if (isOption) this[key] = field;
    return isOption;
  }
}

class SchemaMetadata {
  constructor() {
    this.kind = 'struct';
    this.scope = 'local';
    this.store = 'memory';
    this.allow = 'write';
    this.parent = '';
    this.indexes = Object.create(null);
    this.options = new Options();
    this.custom = {};
    this.references = new Set();
    this.relations = new Set();
  }

  #setMany(values) {
    const { kind, scope, store, allow, parent, ...custom } = values;
    this.kind = kind || this.kind;
    this.scope = scope || this.scope;
    this.store = store || this.store;
    this.allow = allow || this.allow;
    this.parent = parent || this.parent;
    this.custom = custom;
  }

  updateFromSchema({ references = [], relations = [] }) {
    for (const ref of references) this.references.add(ref);
    for (const rel of relations) this.relations.add(rel);
  }

  updateFromKind({ kind, meta, root }) {
    const { defs, metadata } = getKindMetadata(kind, meta, root);
    this.#setMany(metadata);
    return defs;
  }

  extractMetadata(defs) {
    const fields = Object.create(null);
    for (const key of Object.keys(defs)) {
      const field = defs[key];
      if (this.options.extract(key, field)) continue;
      if (field && typeof field === 'object') {
        const { index, primary, unique, many } = field;
        const isIndex = Array.isArray(index || primary || unique);
        if (isIndex || many) this.indexes[key] = field;
        if (isIndex) continue;
      }
      fields[key] = field;
    }
    return fields;
  }

  validate(value, path = this.name, result = new ValidationResult()) {
    if (!this.options.validate) return result;
    try {
      return result.add(this.options.validate(value, path), path);
    } catch (err) {
      return result.add(`validation failed ${String(err)}`, path);
    }
  }
}

module.exports = { ValidationResult, SchemaMetadata };
