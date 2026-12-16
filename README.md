# Metaschema

Metadata schema and interface (contract) definition language

[![ci](https://github.com/metarhia/metaschema/workflows/Testing%20CI/badge.svg)](https://github.com/metarhia/metaschema/actions?query=workflow%3A%22Testing+CI%22+branch%3Amaster)
[![snyk](https://snyk.io/test/github/metarhia/metaschema/badge.svg)](https://snyk.io/test/github/metarhia/metaschema)
[![npm version](https://badge.fury.io/js/metaschema.svg)](https://badge.fury.io/js/metaschema)
[![npm downloads/month](https://img.shields.io/npm/dm/metaschema.svg)](https://www.npmjs.com/package/metaschema)
[![npm downloads](https://img.shields.io/npm/dt/metaschema.svg)](https://www.npmjs.com/package/metaschema)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/metarhia/metaschema/blob/master/LICENSE)

## Installation

```bash
$ npm i metaschema
```

### Browser modules

Bundlers that honor the `browser` field select the ESM build when you
import from `metaschema`. You can also import the browser API and its
TypeScript declarations explicitly from `metaschema/metaschema.mjs`.
The module exports `Schema`, `Model`, `getKindMetadata` and the schema
constants. File and script loaders are available only in Node.js.

For a static site, serve the two browser modules in the same directory.
MetaSchema imports Metautil from `./metautil.js`.

```sh
mkdir -p public
cp node_modules/metaschema/metaschema.mjs public/metaschema.js
cp node_modules/metautil/metautil.mjs public/metautil.js
```

```html
<script type="module">
  import { Schema } from './metaschema.js';

  const item = Schema.from({ count: { type: 'integer', min: 0 } });
  console.log(item.check({ count: 1 }).valid);
</script>
```

## Examples

### Basic Schema Usage

```js
const { Schema } = require('metaschema');

const schema = Schema.from({
  name: {
    first: 'string',
    last: 'string',
    third: '?string',
  },
  age: 'number',
  levelOne: {
    levelTwo: {
      levelThree: { type: 'enum', enum: [1, 2, 3] },
    },
  },
  collection: { array: { array: 'number' } },
});

const data = {
  name: {
    first: 'a',
    last: 'b',
  },
  age: 5,
  levelOne: { levelTwo: { levelThree: 1 } },
  collection: [
    [1, 2, 3],
    [3, 5, 6],
  ],
};

console.log(schema.check(data));
// Output: ValidationResult { errors: [], valid: true }
```

### Validation

Create a schema once and reuse it. MetaSchema reads the definition without
modifying it. Each call to `check()` returns an independent result with a
`valid` flag and an array of `errors`.

```js
const { Schema } = require('metaschema');

const team = Schema.from({
  members: { array: { name: 'string' }, length: { min: 1 } },
  tags: { set: 'string', length: 5 },
  scores: { map: { string: 'number' } },
  'note?': 'string',
});

const result = team.check({
  members: [{ name: 'Ada' }, {}],
  tags: new Set(),
  scores: new Map(),
});

console.log(result.errors);
// ['Field "members[1].name" is required']
```

- A record checks its own fields. Inherited values cannot satisfy a
  required field. Undeclared own enumerable string keys are rejected at
  every level, including `constructor`, `toString` and `__proto__`.
  Records and object dictionaries accept objects from other VM contexts
  and objects with a null prototype. Arrays need an array declaration.
- Required collections may be empty. Use `length: { min: 1 }` to require
  entries. A number sets the maximum, and `[min, max]` sets both bounds.
  Bounds are inclusive. Arrays and strings use their length, sets and maps
  use their size, and objects count their own enumerable string keys.
- A field validator receives `(value, path)`. Return `true`, `null` or
  `undefined` for success. Return `false`, a message or an array of messages
  to report errors. Type mismatches skip the field validator. Creating
  a schema throws a `TypeError` if the `validate` option is not a function.

### Optional and nullable fields

`required` controls presence and explicit `undefined`. Set `nullable` to
control `null` independently. An optional field accepts explicit
`undefined` just like an omitted field. Accepted nulls and omitted values
skip validation.

| Field declaration                           | May omit | Accepts `undefined` | Accepts `null` |
| ------------------------------------------- | -------- | ------------------- | -------------- |
| `n: 'number'`                               | No       | No                  | No             |
| `'n?': { type: 'number', nullable: false }` | Yes      | Yes                 | No             |
| `n: { type: 'number', nullable: true }`     | No       | No                  | Yes            |
| `'n?': { type: 'number', nullable: true }`  | Yes      | Yes                 | Yes            |

Without an explicit `nullable`, existing optional forms such as `'?number'`,
`'n?': 'number'` and `{ type: 'number', required: false }` still accept both
`null` and `undefined`. The same rules apply to root schemas, nested
`{ schema: fields }` declarations and collection items. Generated TypeScript
includes `| undefined` on optional fields for `exactOptionalPropertyTypes`.

### Object dictionaries and scalar types

```js
const { Schema } = require('metaschema');

const name = (key) => /^[^./]+$/.test(key) || 'invalid name';
const duration = { type: 'integer', min: 0, max: 2147483647, nullable: false };
const methods = {
  type: 'object',
  key: name,
  value: { 'timeout?': duration },
};
const services = Schema.from({
  units: { type: 'object', key: name, value: { methods } },
});

const send = { timeout: null };
const data = { units: { chat: { methods: { send } } } };
console.log(services.check(data, 'services').errors);
// ['Field "services.units.chat.methods.send.timeout" must not be null']

const handlers = Schema.from({
  type: 'object',
  key: { type: 'string', length: [1, 64] },
  value: 'callable',
  length: { min: 1, max: 100 },
});
```

Use `key: 'string'` for unrestricted keys, a validator receiving
`(key, path)` for application rules, or a scalar declaration such as
`{ enum: ['read', 'write'] }`. The key and value share the entry path.
For checked names, the path quotes keys containing dots, e.g.
`units["chat.v2"]`. Empty dictionaries are valid by default. Set
`length: { min: 1 }` to require entries. An upper bound of zero allows
only an empty dictionary.

- `integer` uses `Number.isInteger()`. Optional `min` and `max` bounds
  are inclusive integers. For example, a port uses
  `{ type: 'integer', min: 0, max: 65535 }`.
- `callable` checks `typeof value === 'function'`, including across VM
  contexts. TypeScript represents these scalars as `number` and `Function`.
- For a reusable custom check, use a field such as
  `{ type: 'scalar', validate: (value) => value instanceof Date }`.
  The validator receives a non-null value and its full path. TypeScript
  uses `NonNullable<unknown>` for the underlying value. Prefer a built-in
  type with `validate` when it describes the input more precisely.
  A named model scalar can also provide just `kind: 'scalar'` and `checkType`.

### Schema Constructor

```js
const { Schema } = require('metaschema');

const schema = new Schema('User', {
  name: 'string',
  email: 'string',
  age: 'number',
  active: 'boolean',
});

console.log(schema.name); // 'User'
console.log(schema.kind); // 'struct'
console.log(schema.scope); // 'local'
```

### Model Usage

```js
const { Model } = require('metaschema');

const types = {
  string: { metadata: { pg: 'varchar' } },
  number: { metadata: { pg: 'integer' } },
  boolean: { metadata: { pg: 'boolean' } },
};

const entities = new Map();
entities.set('User', {
  Entity: { scope: 'application', store: 'persistent' },
  name: 'string',
  email: { type: 'string', unique: true },
  age: 'number',
});

const model = new Model(types, entities);
console.log(model.dts); // Generated TypeScript definitions
```

### References and namespaces

```js
const { Model, Schema } = require('metaschema');

const directory = new Model({}, [['Person', { name: 'string' }]]);
const team = new Schema('Team', {
  lead: 'Person',
  members: { many: 'Person' },
});

team.attach(directory);
console.log(team.checkConsistency()); // []
console.log(team.check({ lead: { name: 'Ada' }, members: [] }).valid); // true
team.detach(directory);
```

A single reference describes a many-to-one relation. A `many` reference
expects an array and describes a one-to-many relation. Validation uses
the referenced objects. Generated TypeScript declarations use string IDs
for these relations, such as `leadId` and `membersId`.

Pass models to the constructor or `Schema.from()` to resolve custom field
types during construction. The first explicit definition wins. Type
registries are read-only and model metadata is local to each model.
`attach()` and `detach()` return the schema and change reference lookup
immediately. Already constructed fields keep their types.

Use `schema.toInterface('Team')` for one TypeScript declaration or
`model.dts` for the model in dependency order. Scalar schemas produce type
aliases. Check `model.warnings` for unresolved references and cycles.

### Loader Functions

```js
const { createSchema, loadSchema, loadModel } = require('metaschema');

// Create schema from string
const schema1 = createSchema('User', "({ name: 'string', age: 'number' })");

// Load schema from file
const schema2 = await loadSchema('./schemas/user.js');

// Load entire model from directory
const model = await loadModel('./schemas');
```

### Schema Kinds and Metadata

```js
const { Schema, KIND, SCOPE, STORE } = require('metaschema');

console.log(KIND); // ['struct', 'scalar', 'form', 'projection', ...]
console.log(SCOPE); // ['application', 'global', 'local']
console.log(STORE); // ['persistent', 'memory']

const entitySchema = new Schema('Company', {
  Entity: { scope: 'application', store: 'persistent' },
  name: 'string',
  address: 'string',
});
```

## Development

Run `npm run build` after changing browser code. The build uses
`metarhia-build` and the module order in `build.json`. Commit the generated
`metaschema.mjs` with the sources. `npm test` compares it with a fresh
build, checks the browser API and runs linting, type checks and tests.

Run `node benchmark/validation.js` to measure construction and validation
separately. Compare medians on the same machine and Node.js version.

## License & Contributors

Copyright (c) 2017-2025 [Metarhia contributors](https://github.com/metarhia/metaschema/graphs/contributors).
Metaschema is [MIT licensed](./LICENSE).\
Metaschema is a part of [Metarhia](https://github.com/metarhia) technology stack.
