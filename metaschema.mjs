import { toLowerCamel, isFirstUpper, firstKey } from './metautil.js';

// util.js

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

// kinds.js

const KIND_ENT = ['entity', 'registry', 'dictionary'];
const KIND_AUX = ['journal', 'details', 'relation', 'view'];
const KIND_STORED = [...KIND_ENT, ...KIND_AUX];
const KIND_MEMORY = ['struct', 'scalar', 'form', 'projection'];
const KIND = [...KIND_MEMORY, ...KIND_STORED];

const SCOPE = ['application', 'global', 'local'];
const STORE = ['persistent', 'memory'];
const ALLOW = ['write', 'append', 'read'];

const kindStored = (kind, meta, root) => {
  const { scope = 'application', store = 'persistent', allow = 'write' } = meta;
  const metadata = { ...meta, kind, scope, store, allow };
  const id = root?.name ? `${toLowerCamel(root.name)}Id` : 'id';
  const defs = Object.create(null);
  defs[id] = '?string';
  return { defs, metadata };
};

const kindMemory = (kind, meta) => {
  const { scope = 'local', store = 'memory', allow = 'write' } = meta;
  const metadata = { ...meta, kind, scope, store, allow };
  const defs = Object.create(null);
  return { defs, metadata };
};

const projection = (kind, meta, root) => {
  const { defs, metadata } = kindMemory(kind, meta);
  const { schema, fields } = meta;
  if (!schema || !Array.isArray(fields)) {
    throw new TypeError('Projection requires a schema and an array of fields');
  }
  const entity = root?.findReference(schema);
  if (!entity) {
    throw new Error(`Projection parent "${schema}" is not found`);
  }
  metadata.parent = schema;
  for (const key of fields) {
    if (!Object.hasOwn(entity.fields, key)) {
      throw new Error(`Unknown projection field "${schema}.${key}"`);
    }
    defs[key] = entity.fields[key];
  }
  return { defs, metadata };
};

const KIND_METADATA = Object.create(null);
for (const kind of KIND_STORED) {
  KIND_METADATA[kind] = kindStored;
}
KIND_METADATA.projection = projection;

const getKindMetadata = (kind, meta = {}, root) => {
  const handler = KIND_METADATA[kind] || kindMemory;
  return handler(kind, meta, root);
};

const constants = { KIND, KIND_STORED, KIND_MEMORY, SCOPE, STORE, ALLOW };

for (const values of Object.values(constants)) Object.freeze(values);

// metadata.js

class ValidationResult {
  #ancestors;

  errors = [];
  valid = true;

  // Only the current branch matters. Siblings may share the same object.
  visit(validator, source, path) {
    this.#ancestors ??= new Set();
    if (this.#ancestors.has(source)) {
      return this.add('circular reference', path);
    }
    this.#ancestors.add(source);
    try {
      return validator.check(source, path, this);
    } finally {
      this.#ancestors.delete(source);
    }
  }

  add(error, path = '') {
    if (error === null || error === undefined || error === true) return this;
    if (error === this) return this;
    if (error instanceof ValidationResult) {
      for (const message of error.errors) this.errors.push(message);
    } else if (Array.isArray(error)) {
      for (const message of error) this.add(message, path);
    } else {
      const message = error === false ? 'validation error' : String(error);
      const formatted = message.startsWith('Field "');
      this.errors.push(formatted ? message : `Field "${path}" ${message}`);
    }
    this.valid = this.errors.length === 0;
    return this;
  }
}

class Options {
  validate = null;
  format = null;
  parse = null;
  serialize = null;

  extract(key, field) {
    const isOption = typeof field === 'function' && Object.hasOwn(this, key);
    if (isOption) this[key] = field;
    return isOption;
  }
}

class SchemaMetadata {
  constructor() {
    this.kind = 'struct';
    this.scope = 'local';
    this.store = 'memory';
    this.allow = 'write';
    this.parent = '';
    this.indexes = Object.create(null);
    this.options = new Options();
    this.custom = {};
    this.references = new Set();
    this.relations = new Set();
  }

  #setMany(values) {
    const { kind, scope, store, allow, parent, ...custom } = values;
    this.kind = kind || this.kind;
    this.scope = scope || this.scope;
    this.store = store || this.store;
    this.allow = allow || this.allow;
    this.parent = parent || this.parent;
    this.custom = custom;
  }

  updateFromSchema({ references, relations }) {
    for (const ref of references) this.references.add(ref);
    for (const rel of relations) this.relations.add(rel);
  }

  updateFromKind({ kind, meta }) {
    const { defs, metadata } = getKindMetadata(kind, meta, this);
    this.#setMany(metadata);
    return defs;
  }

  extractMetadata(defs) {
    const fields = Object.create(null);
    for (const key of Object.keys(defs)) {
      const field = defs[key];
      if (this.options.extract(key, field)) continue;
      if (field && typeof field === 'object') {
        const { index, primary, unique, many } = field;
        const isIndex = Array.isArray(index || primary || unique);
        if (isIndex || many) this.indexes[key] = field;
        if (isIndex) continue;
      }
      fields[key] = field;
    }
    return fields;
  }

  validate(value, path = this.name, result = new ValidationResult()) {
    if (!this.options.validate) return result;
    try {
      return result.add(this.options.validate(value, path), path);
    } catch (err) {
      return result.add(`validation failed ${String(err)}`, path);
    }
  }
}

// struct.js

class Struct {
  #children = [];

  constructor(definitions, prep) {
    const fields = Object.create(null);
    for (const key of Object.keys(definitions)) {
      const entry = definitions[key];
      const { field, required } = formatters.key(key);
      if (Object.hasOwn(fields, field)) {
        throw new TypeError(`Duplicate field "${field}"`);
      }
      if (typeof entry === 'function') {
        if (key === 'validate') continue;
        fields[field] = entry;
        continue;
      }
      const child = prep.create(entry);
      if (!required) child.required = false;
      fields[field] = child;
      this.#children.push([field, child]);
    }
    this.fields = Object.freeze(fields);
  }

  check(source, path, result) {
    const error = this.checkType(source, path, result);
    return error ? result.add(error, path) : result;
  }

  checkType(source, path, result) {
    if (!isRecord(source)) return 'expected an object';
    const { fields } = this;
    for (const [name, type] of this.#children) {
      if (Object.hasOwn(source, name)) {
        type.check(source[name], fieldPath(path, name), result);
      } else if (type.required) {
        result.add('is required', fieldPath(path, name));
      }
    }
    for (const name of Object.keys(source)) {
      if (!Object.hasOwn(fields, name)) {
        result.add('is not expected', fieldPath(path, name));
      }
    }
    return null;
  }

  toJSON() {
    return this.fields;
  }
}

// prototypes/abstract.js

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

// prototypes/scalars.js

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

// prototypes/collections.js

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

// prototypes/reference.js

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

// prototypes/schema.js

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

// prototypes/tuple.js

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

// prototypes/json.js

const json = {
  kind: 'struct',

  checkType(value) {
    const isObject = value !== null && typeof value === 'object';
    if (!isObject) return 'expected an object';
    return null;
  },
};

// types.js

const PROTOTYPES = {
  ...scalars,
  ...collections,
  reference,
  many: reference,
  one: reference,
  schema,
  tuple,
  json,
};

const createType = (name, prototype, metadata, base = name) => {
  class Type extends AbstractType {
    static metadata = Object.freeze({ ...metadata });
    static type = name;
    static base = base;
    static kind = prototype.kind;
  }
  Object.assign(Type.prototype, prototype);
  return Type;
};

const createTypes = (prototypes) => {
  const types = Object.create(null);
  for (const pair of Object.entries(prototypes)) {
    const name = pair[0];
    const proto = pair[1];
    types[name] = createType(name, proto);
  }
  return types;
};

const TYPES = Object.freeze(createTypes(PROTOTYPES));

const checkCustomType = ({ kind, checkType, construct }) => {
  if (typeof checkType !== 'function') {
    throw new TypeError('Custom type requires a checkType function');
  }
  if (kind === 'scalar' && construct === undefined) return;
  if (typeof construct !== 'function') {
    throw new TypeError('Custom type requires a construct function');
  }
};

const typeFactory = (customTypes = {}) => {
  const entries = Object.entries(customTypes);
  if (entries.length === 0) return TYPES;
  const types = Object.assign(Object.create(null), TYPES);
  for (const pair of entries) {
    const name = pair[0];
    const value = pair[1];
    const { js, metadata, ...rest } = value;
    const builtin = Object.hasOwn(TYPES, name);
    const override =
      builtin && PROTOTYPES[name].namedOnly && (js || rest.checkType);
    const base = builtin && !override ? name : js;
    const known = Object.hasOwn(PROTOTYPES, base);
    if (!known) checkCustomType(rest);
    const proto = known ? PROTOTYPES[base] : rest;
    types[name] = createType(name, proto, metadata, base);
  }
  return Object.freeze(types);
};

// preprocessor.js

class Preprocessor {
  constructor(root) {
    this.root = root;
    this.types = root.types;
  }

  create(source) {
    // Projections rebind the compiled type and its references to a new root.
    if (source instanceof AbstractType) {
      const Type = source.constructor;
      return new Type(source, this);
    }
    const { Type, defs } = this.parse(source);
    return new Type(defs, this);
  }

  parse(source) {
    const { types, root } = this;
    if (typeof source === 'string') return this.namedType(source);
    if (Array.isArray(source)) {
      return { Type: types.tuple, defs: { value: source } };
    }
    if (!source || typeof source !== 'object') {
      throw new TypeError(`Invalid definition: "${String(source)}"`);
    }
    const schema = root.constructor.extractSchema(source);
    if (schema) {
      root.updateFromSchema(schema);
      const wrapper = schema === source ? { schema } : source;
      const { required, nullable } = schema;
      const defs =
        nullable === undefined ? wrapper : { required, nullable, ...wrapper };
      return { Type: types.schema, defs };
    }
    const first = firstKey(source);
    if (first && isFirstUpper(first)) {
      const { [first]: meta, ...fields } = source;
      const kind = toLowerCamel(first);
      return {
        Type: types.schema,
        defs: { schema: fields },
        kindMeta: { kind, meta },
      };
    }
    if (typeof source.type === 'string') {
      return this.namedType(source.type, source);
    }
    if (first) {
      const { field: type, required } = formatters.key(first, source.required);
      // Adding a named scalar must not reserve an existing record field.
      if (Object.hasOwn(types, type) && !types[type].prototype.namedOnly) {
        const { [first]: def, ...rest } = source;
        const defs = { ...rest, type, [type]: def, required };
        return { Type: types[type], defs };
      }
    }
    return { Type: types.schema, defs: { schema: source } };
  }

  namedType(name, source) {
    const { types } = this;
    const { type, required } = formatters.type(name, source?.required);
    if (isFirstUpper(type)) {
      return {
        Type: types.reference,
        defs: { ...source, one: type, required },
      };
    }
    if (!Object.hasOwn(types, type)) throw new Error(`Unknown type ${type}`);
    return { Type: types[type], defs: { ...source, required } };
  }
}

// interface.js

const identifier = /^[A-Za-z_$][\w$]*$/u;

const property = (key) => (identifier.test(key) ? key : JSON.stringify(key));

const literal = (value) => {
  if (typeof value === 'bigint') return `${value}n`;
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (['boolean', 'number', 'string'].includes(typeof value)) {
    return JSON.stringify(value);
  }
  return 'unknown';
};

const withPresence = (type, def) => {
  if (allowsNull(def)) type += ' | null';
  if (!def.required) type += ' | undefined';
  return type;
};

const members = (fields, render) => {
  const lines = [];
  for (const [key, def] of Object.entries(fields)) {
    if (typeof def === 'function') continue;
    const name = def.one || def.many ? `${key}Id` : key;
    const field = property(name);
    const type = render(def);
    lines.push(`${field}${def.required ? '' : '?'}: ${type};`);
  }
  return lines;
};

const tupleType = (items, render) => {
  const last = items.findLastIndex((item) => item.required);
  const types = items.map((item, index) => {
    const type = render(item);
    return index <= last ? type : `(${type})?`;
  });
  return `[${types.join(', ')}]`;
};

const baseType = (def, render, presence) => {
  if (def.one || def.many) return def.many ? 'string[]' : 'string';
  if (def.scalar === 'function') return 'Function';
  if (def.scalar) return def.scalar;
  if (def.enum) {
    const values =
      presence.required && presence.nullable === undefined
        ? def.enum
        : def.enum.filter((value) => value !== null && value !== undefined);
    return values.map(literal).join(' | ') || 'never';
  }
  if (def.schema) {
    const { fields } = def.schema;
    if (fields instanceof AbstractType) {
      return baseType(fields, render, presence);
    }
    return `{ ${members(fields, render).join(' ')} }`;
  }
  const element = () => render(def.value);
  switch (def.constructor.base) {
    case 'array':
      return `Array<${element()}>`;
    case 'object':
      return `Record<string, ${element()}>`;
    case 'map':
      return `Map<${def.key}, ${element()}>`;
    case 'set':
      return `Set<${element()}>`;
    case 'tuple':
      return tupleType(def.value, render);
    case 'json':
      return 'object';
    case 'scalar':
      return 'NonNullable<unknown>';
    default:
      return 'unknown';
  }
};

const fieldType = (def, presence = def) => {
  // A legacy wrapper can require the key while its schema accepts empty values.
  const inner = def.schema;
  if (
    presence.required &&
    presence.nullable === undefined &&
    inner?.required === false
  ) {
    presence = inner;
  }
  return withPresence(baseType(def, fieldType, presence), presence);
};

const toInterface = (name, fields, schema) => {
  if (!identifier.test(name)) {
    throw new TypeError(`Invalid type name "${name}"`);
  }
  if (fields instanceof AbstractType) {
    return `type ${name} = ${fieldType(fields, schema)};`;
  }
  const lines = members(fields, fieldType).map((member) => `  ${member}`);
  if (!schema.required || allowsNull(schema)) {
    const end = withPresence('}', schema);
    return [`type ${name} = {`, ...lines, `${end};`].join('\n');
  }
  return [`interface ${name} {`, ...lines, '}'].join('\n');
};

// schema.js

class Schema extends SchemaMetadata {
  #validator;

  static from(source, namespaces) {
    return new Schema('', source, namespaces);
  }

  static extractSchema(def) {
    if (def instanceof Schema) return def;
    if (def?.schema instanceof Schema) return def.schema;
    return null;
  }

  constructor(name, raw, namespaces = []) {
    if (raw instanceof Schema) return raw;
    super();
    this.name = name;
    this.namespaces = new Set(namespaces);
    const preprocessor = new Preprocessor(this);
    const { Type, defs, kindMeta } = preprocessor.parse(raw);
    this.required = defs.required ?? true;
    this.nullable = formatters.nullable(defs.nullable);
    const validate = formatters.validate(defs.validate);
    if (Type.type !== 'schema') {
      this.kind = Type.kind;
      this.#validator = new Type(defs, preprocessor);
    } else if (defs.schema instanceof Schema) {
      this.#validator = defs.schema;
      if (validate) this.options.validate = validate;
    } else {
      if (!isRecord(defs.schema)) {
        throw new TypeError('Expected a schema definition');
      }
      const fields = this.extractMetadata(defs.schema);
      if (validate) this.options.validate = validate;
      if (kindMeta) Object.assign(fields, this.updateFromKind(kindMeta));
      this.#validator = new Struct(fields, preprocessor);
    }
  }

  get fields() {
    const validator = this.#validator;
    if (validator instanceof Struct || validator instanceof Schema) {
      return validator.fields;
    }
    return validator;
  }

  get types() {
    const { namespaces } = this;
    if (namespaces.size === 0) return TYPES;
    if (namespaces.size === 1) return namespaces.values().next().value.types;
    const types = Object.assign(Object.create(null), TYPES);
    // Resolve explicit types in the same order as entity references.
    for (const ns of namespaces) {
      for (const name of Object.keys(ns.types)) {
        if (types[name] === TYPES[name]) types[name] = ns.types[name];
      }
    }
    return Object.freeze(types);
  }

  checkConsistency() {
    const warn = [];
    const { name, references, types } = this;
    for (const ref of references) {
      if (isFirstUpper(ref)) {
        const entity = this.findReference(ref);
        if (!entity) {
          warn.push(`Warning: "${ref}" referenced by "${name}" is not found`);
        }
      } else if (!types[ref]) {
        warn.push(`Warning: type "${ref}" is not found in "${name}"`);
      }
    }
    return warn;
  }

  findReference(name) {
    for (const ns of this.namespaces) {
      const entity = ns.entities.get(name);
      if (entity) return entity;
    }
    return null;
  }

  check(source, path = this.name, result = new ValidationResult()) {
    if (source === undefined || source === null) {
      const checked = checkEmpty(this, source, path, result);
      if (checked) return checked;
    }
    const isWrapper = this.#validator instanceof Schema;
    if (this.options.validate && (isWrapper || isRecord(source))) {
      this.validate(source, path, result);
    }
    if (this.relations.size && this.#validator instanceof Struct) {
      return result.visit(this.#validator, source, path);
    }
    return this.#validator.check(source, path, result);
  }

  toInterface(name = this.name || 'Schema') {
    if (
      this.required &&
      this.nullable === undefined &&
      this.#validator instanceof Schema
    ) {
      return this.#validator.toInterface(name);
    }
    return toInterface(name, this.fields, this);
  }

  attach(...namespaces) {
    for (const ns of namespaces) this.namespaces.add(ns);
    return this;
  }

  detach(...namespaces) {
    for (const ns of namespaces) this.namespaces.delete(ns);
    return this;
  }

  toString() {
    return JSON.stringify(this.fields);
  }

  toJSON() {
    return this.fields;
  }
}

// model.js

class Model {
  constructor(types = {}, entities = new Map(), database = null) {
    this.types = typeFactory(types);
    this.entities = new Map();
    this.database = database;
    this.order = new Set();
    this.warnings = [];
    const projections = [];
    for (const pair of entities) {
      const name = pair[0];
      const entity = pair[1];
      if (firstKey(entity) === 'Projection') {
        projections.push({ name, entity });
        continue;
      }
      const schema = new Schema(name, entity, [this]);
      this.entities.set(name, schema);
    }
    for (const { name, entity } of projections) {
      const schema = new Schema(name, entity, [this]);
      this.entities.set(name, schema);
    }
    this.preprocess();
  }

  preprocess() {
    const { entities, order, warnings } = this;
    order.clear();
    warnings.length = 0;
    for (const pair of entities) {
      const name = pair[0];
      const entity = pair[1];
      if (name.startsWith('.')) continue;
      const warn = entity.checkConsistency();
      warnings.push(...warn);
    }
    if (entities.has('Identifier')) order.add('Identifier');
    for (const name of entities.keys()) {
      if (!name.startsWith('.')) this.reorderEntity(name);
    }
  }

  reorderEntity(name) {
    const { entities, order } = this;
    if (!entities.has(name) || order.has(name)) return;
    // Each iterator resumes where it left off after visiting a dependency.
    const active = new Set([name]);
    const stack = [{ name, refs: entities.get(name).references.values() }];
    while (stack.length) {
      const { name: current, refs } = stack.at(-1);
      const { value: ref, done } = refs.next();
      if (done) {
        order.add(current);
        active.delete(current);
        stack.pop();
        continue;
      }
      if (ref === current || order.has(ref) || !entities.has(ref)) continue;
      if (active.has(ref)) {
        const path = [...active];
        const cycle = [...path.slice(path.indexOf(ref)), ref];
        this.warnings.push(`Recursive dependency: ${cycle.join(' -> ')}`);
        continue;
      }
      const next = entities.get(ref);
      active.add(ref);
      stack.push({ name: ref, refs: next.references.values() });
    }
  }

  get dts() {
    const { entities, order } = this;
    const dts = [];
    for (const name of order) {
      const schema = entities.get(name);
      dts.push(schema.toInterface(name));
    }
    return `${dts.join('\n\n')}\n`;
  }
}

export {
  KIND,
  KIND_STORED,
  KIND_MEMORY,
  SCOPE,
  STORE,
  ALLOW,
  getKindMetadata,
  Schema,
  Model,
};
