'use strict';

const tuple = {
  kind: 'struct',

  construct(def, prep) {
    const items = def.value ?? def.tuple;
    if (!Array.isArray(items)) throw new TypeError('Expected tuple definition');
    this.value = items.map((item) => {
      let name;
      let scalar = item;
      if (item && typeof item === 'object' && !item.type && !item.enum) {
        const keys = Object.keys(item);
        if (keys.length !== 1) throw new TypeError('Invalid named tuple item');
        name = keys[0];
        scalar = item[name];
      }
      const type = prep.create(scalar);
      if (type.kind !== 'scalar') {
        throw new TypeError(`Type ${scalar} is not a scalar`);
      }
      if (name) type.name = name;
      return type;
    });
  },

  checkType(source, path, result) {
    if (!Array.isArray(source)) return 'expected a tuple';
    if (source.length > this.value.length) {
      result.add(`expected at most ${this.value.length} items`, path);
    }
    for (let index = 0; index < this.value.length; index += 1) {
      const scalar = this.value[index];
      scalar.check(source[index], `${path}[${index}]`, result);
    }
    return null;
  },
};

module.exports = { tuple };
