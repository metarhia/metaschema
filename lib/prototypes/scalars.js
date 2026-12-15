'use strict';

const scalar = {
  kind: 'scalar',

  construct() {},

  checkType(value) {
    if (typeof value === this.scalar) return null;
    return `not of expected type: ${this.scalar}`;
  },
};

const enumerable = {
  kind: 'scalar',

  construct(def) {
    if (!Array.isArray(def.enum)) {
      throw new TypeError('Expected an array of enum values');
    }
    this.enum = def.enum;
  },

  checkType(value) {
    if (this.enum.includes(value)) return null;
    const variants = this.enum.join(', ');
    return `value is not of enum: ${variants}`;
  },
};

const string = { scalar: 'string', rules: ['length'], ...scalar };
const number = { scalar: 'number', rules: ['length'], ...scalar };
const bigint = { scalar: 'bigint', rules: ['length'], ...scalar };
const boolean = { scalar: 'boolean', ...scalar };

module.exports = { string, number, bigint, boolean, enum: enumerable };
