'use strict';

const { ValidationResult } = require('../metadata.js');
const { checkEmpty, formatters, checkLength } = require('../util.js');

class AbstractType {
  #root;

  get root() {
    return this.#root;
  }

  constructor(def, preprocessor) {
    this.#root = preprocessor.root;
    this.required = def.required ?? true;
    this.type = this.constructor.type;
    for (const key of Object.keys(def)) {
      if (key === 'type' || key === this.type || key === 'required') continue;
      if (key === 'root' || key === '__proto__') continue;
      if (key === 'nullable') {
        this.nullable = formatters.nullable(def.nullable);
      } else if (key === 'validate') {
        this.validate = formatters.validate(def.validate);
      } else if (key === 'length') {
        if (!this.rules?.includes(key)) {
          throw new TypeError(`Type "${this.type}" does not support length`);
        }
        this.length = formatters.length(def.length);
      } else {
        this[key] = def[key];
      }
    }
    this.construct?.(def, preprocessor);
    this.root.references.add(this.type);
  }

  check(value, path = '', result = new ValidationResult()) {
    if (value === undefined || value === null) {
      const checked = checkEmpty(this, value, path, result);
      if (checked) return checked;
    }
    try {
      const error = this.checkType(value, path, result);
      if (error !== null && error !== undefined && error !== true) {
        return result.add(error, path);
      }
      if (this.length && this.constructor.base !== 'object') {
        const size = this.size?.(value) ?? value.length ?? value;
        result.add(checkLength(size, this.length), path);
      }
      if (this.validate) result.add(this.validate(value, path), path);
    } catch (err) {
      result.add(`validation failed ${String(err)}`, path);
    }
    return result;
  }
}

module.exports = { AbstractType };
