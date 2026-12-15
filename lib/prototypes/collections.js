'use strict';

const { fieldPath, isRecord } = require('../util.js');

// The native methods also recognize collections from another JS realm.
const isCollection = (value, Type) => {
  if (!value || typeof value !== 'object') return false;
  try {
    Type.prototype.has.call(value, undefined);
    return true;
  } catch {
    return false;
  }
};

const object = {
  rules: ['length'],
  kind: 'struct',

  construct(def, prep) {
    const short = def[this.type];
    let { key, value } = def;
    if (short) {
      const keys = Object.keys(short);
      if (keys.length !== 1) {
        throw new TypeError(`Expected a single key type for ${this.type}`);
      }
      key = keys[0];
      value = short[key];
    }
    if (!key) throw new TypeError(`Missing key type for ${this.type}`);
    if (this.constructor.base === 'object' && key !== 'string') {
      throw new TypeError('Object keys must be strings');
    }
    this.key = key;
    this.value = prep.create(value);
  },

  checkType(source, path, result) {
    if (!isRecord(source)) return 'expected an object';
    for (const key of Object.keys(source)) {
      const nested = fieldPath(path, key);
      this.value.check(source[key], nested, result);
    }
    return null;
  },

  size(value) {
    return Object.keys(value).length;
  },
};

const map = {
  ...object,

  checkType(source, path, result) {
    if (!isCollection(source, Map)) return 'expected a Map';
    for (const pair of source) {
      const key = pair[0];
      const value = pair[1];
      const nested = fieldPath(path, String(key));
      if (typeof key !== this.key) {
        result.add(`expected a key of type ${this.key}`, nested);
      } else {
        this.value.check(value, nested, result);
      }
    }
    return null;
  },

  size(value) {
    return value.size;
  },
};

const array = {
  kind: 'struct',
  rules: ['length'],

  construct(def, prep) {
    this.value = prep.create(def[this.type] ?? def.value);
  },

  checkType(source, path, result) {
    if (!this.isInstance(source)) return `not of expected type: ${this.type}`;
    let index = 0;
    for (const item of source) {
      this.value.check(item, `${path}[${index}]`, result);
      index += 1;
    }
    return null;
  },

  isInstance: Array.isArray,
};

const set = {
  ...array,

  isInstance(value) {
    return isCollection(value, Set);
  },

  size(value) {
    return value.size;
  },
};

module.exports = { object, map, array, set };
