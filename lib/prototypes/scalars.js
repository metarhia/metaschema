'use strict';

const scalar = {
  kind: 'scalar',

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
const callable = { ...scalar, scalar: 'function', namedOnly: true };

const integer = {
  kind: 'scalar',
  namedOnly: true,
  scalar: 'number',

  construct({ min, max }) {
    if (
      (min !== undefined && !Number.isInteger(min)) ||
      (max !== undefined && !Number.isInteger(max)) ||
      min > max
    ) {
      throw new TypeError('Invalid integer bounds');
    }
  },

  checkType(value) {
    if (!Number.isInteger(value)) return 'expected an integer';
    if (value < this.min) return `must be at least ${this.min}`;
    if (value > this.max) return `must be at most ${this.max}`;
    return null;
  },
};

const custom = {
  kind: 'scalar',
  namedOnly: true,

  construct({ validate }) {
    if (typeof validate !== 'function') {
      throw new TypeError('A scalar requires a validate function');
    }
  },

  checkType(value) {
    if (value === null || value === undefined) return 'expected a value';
    return null;
  },
};

const scalars = {
  string,
  number,
  bigint,
  boolean,
  enum: enumerable,
  callable,
  integer,
  scalar: custom,
};

module.exports = { scalars };
