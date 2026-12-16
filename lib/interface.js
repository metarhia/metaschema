'use strict';

const { AbstractType } = require('./prototypes/abstract.js');
const { allowsNull } = require('./util.js');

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

module.exports = { toInterface };
