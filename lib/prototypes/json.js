'use strict';

const json = {
  kind: 'struct',

  checkType(value) {
    const isObject = value !== null && typeof value === 'object';
    if (!isObject) return 'expected an object';
    return null;
  },
};

module.exports = { json };
