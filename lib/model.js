'use strict';

const { firstKey } = require('metautil');

const { Schema } = require('./schema.js');
const { typeFactory } = require('./types.js');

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
      const first = firstKey(entity);
      const isProjection = first === 'Projection';
      if (isProjection) {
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
      const isMeta = name.startsWith('.');
      const alreadyOrdered = order.has(name);
      if (!isMeta && !alreadyOrdered) this.reorderEntity(name);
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

module.exports = { Model };
