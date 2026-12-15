'use strict';

const { isRecord } = require('../util.js');
const { Struct } = require('../struct.js');

const schema = {
  kind: 'struct',

  construct({ schema }, prep) {
    if (schema instanceof prep.root.constructor) {
      this.schema = schema;
      return;
    }
    const fields = schema instanceof Struct ? schema.fields : schema;
    if (!isRecord(fields)) throw new TypeError('Expected a schema definition');
    this.schema = new Struct(fields, prep);
    if (typeof fields.validate === 'function') {
      this.validate ??= fields.validate;
    }
  },

  checkType(source, path, result) {
    if (this.schema instanceof Struct) {
      return this.schema.checkType(source, path, result);
    }
    this.schema.check(source, path, result);
    return null;
  },
};

module.exports = { schema };
