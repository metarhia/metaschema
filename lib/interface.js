'use strict';

const { AbstractType } = require('./prototypes/abstract.js');

const identifier = /^[A-Za-z_$][\w$]*$/u;

const property = (key) => (identifier.test(key) ? key : JSON.stringify(key));

const literal = (value) => {
  if (typeof value === 'bigint') return `${value}n`;
  if (value === null) return 'null';
  if (['boolean', 'number', 'string'].includes(typeof value)) {
    return JSON.stringify(value);
  }
  return 'unknown';
};

const members = (fields, render) => {
  const lines = [];
  for (const [key, def] of Object.entries(fields)) {
    if (typeof def === 'function') continue;
    const name = def.one || def.many ? `${key}Id` : key;
    const field = property(name);
    const type = render(def);
    if (def.required) lines.push(`${field}: ${type};`);
    else lines.push(`${field}?: ${type} | null;`);
  }
  return lines;
};

const tupleType = (items, render) => {
  const last = items.findLastIndex((item) => item.required);
  const types = items.map((item, index) => {
    const type = render(item);
    if (item.required) return type;
    if (index <= last) return `${type} | null | undefined`;
    return `(${type} | null)?`;
  });
  return `[${types.join(', ')}]`;
};

const nullable = (type, required) =>
  required ? type : `${type} | null | undefined`;

const fieldType = (def) => {
  if (def.one || def.many) return def.many ? 'string[]' : 'string';
  if (def.scalar) return def.scalar;
  if (def.enum) return def.enum.map(literal).join(' | ') || 'never';
  if (def.schema) {
    const { fields } = def.schema;
    if (fields instanceof AbstractType) return fieldType(fields);
    return `{ ${members(fields, fieldType).join(' ')} }`;
  }
  const element = () => nullable(fieldType(def.value), def.value.required);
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
      return tupleType(def.value, fieldType);
    case 'json':
      return 'object';
    default:
      return 'unknown';
  }
};

const toInterface = (name, fields, required) => {
  if (!identifier.test(name)) {
    throw new TypeError(`Invalid type name "${name}"`);
  }
  if (fields instanceof AbstractType) {
    return `type ${name} = ${nullable(fieldType(fields), required)};`;
  }
  const lines = members(fields, fieldType).map((member) => `  ${member}`);
  if (!required) {
    return [`type ${name} = {`, ...lines, '} | null | undefined;'].join('\n');
  }
  return [`interface ${name} {`, ...lines, '}'].join('\n');
};

module.exports = { toInterface };
