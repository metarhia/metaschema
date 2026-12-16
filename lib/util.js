'use strict';

const isRecord = (value) =>
  value !== null &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  Object.prototype.toString.call(value) === '[object Object]';

const allowsNull = (def) => def.nullable ?? !def.required;

const checkEmpty = (def, value, path, result) => {
  const missing = value === undefined;
  if (missing ? !def.required : allowsNull(def)) return result;
  // Legacy enums and custom types may explicitly include null or undefined.
  if (def.nullable === undefined) return null;
  return result.add(missing ? 'is required' : 'must not be null', path);
};

const fieldPath = (path, field) => (path ? `${path}.${field}` : field);

const formatters = {
  nullable: (value) => {
    if (value !== undefined && typeof value !== 'boolean') {
      throw new TypeError('Expected a boolean for nullable');
    }
    return value;
  },

  validate: (value) => {
    if (value !== undefined && value !== null && typeof value !== 'function') {
      throw new TypeError('Expected a function for validate');
    }
    return value;
  },

  type: (type, req = true) => {
    const required = !type.startsWith('?');
    if (required) return { type, required: req };
    const name = type.substring(1);
    return { type: name, required: false };
  },

  key: (key, req = true) => {
    const required = !key.endsWith('?');
    if (required) return { field: key, required: req };
    const field = key.slice(0, -1);
    return { field, required: false };
  },

  length: (length) => {
    if (Number.isFinite(length)) return { max: length };
    const range = Array.isArray(length);
    const min = range ? length[0] : length?.min;
    const max = range ? length[1] : length?.max;
    if (
      (min === undefined && max === undefined) ||
      (min !== undefined && !Number.isFinite(min)) ||
      (max !== undefined && !Number.isFinite(max)) ||
      min > max
    ) {
      throw new TypeError('Invalid length bounds');
    }
    return { min, max };
  },
};

const checkLength = (value, { min, max }) => {
  if (min !== undefined && value < min) return 'value is too short';
  if (max !== undefined && value > max) return 'exceeds the maximum length';
  return null;
};

module.exports = {
  isRecord,
  allowsNull,
  checkEmpty,
  fieldPath,
  formatters,
  checkLength,
};
