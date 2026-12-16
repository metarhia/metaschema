'use strict';

const { checkLength, fieldPath, isRecord } = require('../util.js');

const specialKey = /[.["\\]/u;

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

const objectKey = (key, prep) => {
  if (key === 'string') return key;
  const def =
    typeof key === 'function' ? { type: 'string', validate: key } : key;
  const type = prep.create(def);
  const scalar = type.schema?.fields ?? type;
  if (
    scalar.kind !== 'scalar' ||
    (scalar.scalar && scalar.scalar !== 'string')
  ) {
    throw new TypeError('Object keys must be strings');
  }
  return type;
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
    this.key = this.constructor.base === 'object' ? objectKey(key, prep) : key;
    this.value = prep.create(value);
  },

  checkType(source, path, result) {
    if (!isRecord(source)) return 'expected an object';
    const keys = Object.keys(source);
    const rule = this.key === 'string' ? null : this.key;
    for (const key of keys) {
      // Preserve plain dictionary paths without scanning every string.
      const quoted = !key || (rule && specialKey.test(key));
      const nested = quoted
        ? `${path}[${JSON.stringify(key)}]`
        : fieldPath(path, key);
      if (rule) rule.check(key, nested, result);
      this.value.check(source[key], nested, result);
    }
    if (this.length) result.add(checkLength(keys.length, this.length), path);
    return null;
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

const collections = { object, map, array, set };

module.exports = { collections };
