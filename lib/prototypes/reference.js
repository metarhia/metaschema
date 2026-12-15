'use strict';

const reference = {
  kind: 'struct',

  construct({ many, one }) {
    if (Boolean(many) === Boolean(one)) {
      throw new TypeError('A reference must specify either one or many');
    }
    const type = many ? 'one-to-many' : 'many-to-one';
    this.type = one || many;
    if (many) this.many = many;
    else this.one = one;
    this.root.relations.add({ to: this.type, type });
  },

  checkType(source, path, result) {
    const schema = this.root.findReference(this.type);
    if (!schema) return `Referenced entity "${this.type}" is not found`;
    if (this.one) {
      schema.check(source, path, result);
    } else {
      if (!Array.isArray(source)) return 'expected an array';
      for (let i = 0; i < source.length; i++) {
        schema.check(source[i], `${path}[${i}]`, result);
      }
    }
    return null;
  },
};

module.exports = { reference };
