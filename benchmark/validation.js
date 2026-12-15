'use strict';

const { performance } = require('node:perf_hooks');
const { Model, Schema } = require('..');

const measure = (label, count, run) => {
  for (let i = 0; i < count / 5; i++) run();
  const samples = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    for (let j = 0; j < count; j++) run();
    samples.push((performance.now() - start) / count);
  }
  samples.sort((a, b) => a - b);
  const us = (samples[2] * 1000).toFixed(2);
  console.log(`${label.padEnd(24)} ${us.padStart(8)} µs/op`);
};

const check = (label, schema, data, count, valid = true) => {
  measure(label, count, () => {
    if (schema.check(data).valid !== valid) throw new Error(label);
  });
};

const person = { name: 'string', age: 'number', email: '?string' };
const user = { name: 'Alice', age: 32 };
const people = Array(20).fill(user);
const keys = Array.from({ length: 100 }, (_, i) => `key${i}`);
const fields = Object.fromEntries(keys.map((key) => [key, 'number']));
const values = Object.fromEntries(keys.map((key, i) => [key, i]));
const map = new Map(Object.entries(values));
const model = new Model({}, new Map([['Person', person]]));
const team = new Schema('Team', { people: { many: 'Person' } }, [model]);

console.log(`Node ${process.version}, median of 5 runs`);
measure('Create schema', 10000, () => Schema.from(person));
measure('Create with model', 10000, () => Schema.from(person, [model]));
check('Small struct', Schema.from(person), user, 50000);
const invalid = { age: 'x', extra: 1 };
check('Invalid struct', Schema.from(person), invalid, 20000, false);
check('100 fields', Schema.from(fields), values, 2000);
check('Array of 100', Schema.from({ array: 'string' }), keys, 2000);
check('Set of 100', Schema.from({ set: 'string' }), new Set(keys), 2000);
const dict = { string: 'number' };
check('Object of 100', Schema.from({ object: dict }), values, 2000);
check('Map of 100', Schema.from({ map: dict }), map, 2000);
check('20 references', team, { people }, 3000);
