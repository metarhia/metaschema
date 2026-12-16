'use strict';

const { fieldPath, formatters, isRecord } = require('./util.js');

class Struct {
  #names = [];

  constructor(definitions, prep) {
    const fields = Object.create(null);
    for (const key of Object.keys(definitions)) {
      const entry = definitions[key];
      const { field, required } = formatters.key(key);
      if (Object.hasOwn(fields, field)) {
        throw new TypeError(`Duplicate field "${field}"`);
      }
      if (typeof entry === 'function') {
        if (key === 'validate') continue;
        fields[field] = entry;
        continue;
      }
      const child = prep.create(entry);
      if (!required) child.required = false;
      fields[field] = child;
      this.#names.push(field);
    }
    this.fields = Object.freeze(fields);
  }

  check(source, path, result) {
    const error = this.checkType(source, path, result);
    return error ? result.add(error, path) : result;
  }

  checkType(source, path, result) {
    if (!isRecord(source)) return 'expected an object';
    const { fields } = this;
    for (const name of this.#names) {
      const type = fields[name];
      if (Object.hasOwn(source, name)) {
        type.check(source[name], fieldPath(path, name), result);
      } else if (type.required) {
        result.add('is required', fieldPath(path, name));
      }
    }
    for (const name of Object.keys(source)) {
      if (!Object.hasOwn(fields, name)) {
        result.add('is not expected', fieldPath(path, name));
      }
    }
    return null;
  }

  toJSON() {
    return this.fields;
  }
}

module.exports = { Struct };
