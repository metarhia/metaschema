type Scope = 'global' | 'system' | 'local' | 'application';

type Allow = 'read' | 'write' | 'append';

type Store = 'persistent' | 'memory';

type Kind =
  | 'dictionary'
  | 'registry'
  | 'entity'
  | 'details'
  | 'relation'
  | 'form'
  | 'view'
  | 'projection'
  | 'journal'
  | 'struct'
  | 'scalar';

type Cardinality =
  'one-to-one' | 'one-to-many' | 'many-to-one' | 'many-to-many';

interface Relation {
  to: string;
  type: Cardinality;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export type Validator<T = unknown> = (
  value: T,
  path: string,
) =>
  | boolean
  | string
  | Error
  | readonly (string | Error)[]
  | ValidationResult
  | null
  | undefined;

export interface FieldOptions {
  /** Optional fields also accept explicit undefined. */
  required?: boolean;
  /** Defaults to true for optional fields and false for required fields. */
  nullable?: boolean;
}

export interface IntegerDefinition extends FieldOptions {
  type: 'integer' | '?integer';
  min?: number;
  max?: number;
  validate?: Validator<number>;
}

export interface CallableDefinition extends FieldOptions {
  type: 'callable' | '?callable';
  validate?: Validator<Function>;
}

export interface ScalarDefinition extends FieldOptions {
  type: 'scalar' | '?scalar';
  validate: Validator;
}

export interface ObjectDefinition extends FieldOptions {
  type: 'object' | '?object';
  key: Validator<string> | Definition;
  value: Definition;
  length?: number | readonly [number, number?] | { min?: number; max?: number };
  validate?: Validator<Record<string, unknown>>;
}

export type Definition =
  | string
  | IntegerDefinition
  | CallableDefinition
  | ScalarDefinition
  | ObjectDefinition
  | { readonly [field: string]: Definition }
  | object;

export interface SchemaType {
  readonly type: string;
  readonly kind: Kind;
  readonly metadata: Readonly<Record<string, unknown>>;
}

export type TypeRegistry = Readonly<Record<string, SchemaType>>;

export const KIND: readonly Kind[];
export const KIND_STORED: readonly Kind[];
export const KIND_MEMORY: readonly Kind[];
export const SCOPE: readonly Scope[];
export const STORE: readonly Store[];
export const ALLOW: readonly Allow[];

export function getKindMetadata(
  kind: string,
  meta?: object,
  root?: Schema,
): { defs: object; metadata: object };
export function createSchema(name: string, src: string): Schema;
export function loadSchema(fileName: string): Promise<Schema>;
export function readDirectory(dirPath: string): Promise<Map<string, object>>;
export function loadModel(
  modelPath: string,
  systemTypes?: object,
): Promise<Model>;
export function saveTypes(outputFile: string, model: Model): Promise<void>;

export class Schema {
  static from(raw: Definition, namespaces?: Iterable<Model>): Schema;
  static extractSchema(def: unknown): Schema | null;

  required: boolean;
  nullable: boolean | undefined;
  kind: Kind;
  scope: Scope;
  store: Store;
  allow: Allow;
  parent: string;
  indexes: object;
  options: {
    validate: Function | null;
    format: Function | null;
    parse: Function | null;
    serialize: Function | null;
  };
  custom: object;
  readonly fields: object;
  name: string;
  readonly namespaces: Set<Model>;
  references: Set<string>;
  relations: Set<Relation>;

  constructor(name: string, raw: Definition, namespaces?: Iterable<Model>);
  get types(): TypeRegistry;
  checkConsistency(): Array<string>;
  findReference(name: string): Schema | null;
  check(value: unknown, path?: string): ValidationResult;
  toInterface(name?: string): string;
  attach(...namespaces: Array<Model>): this;
  detach(...namespaces: Array<Model>): this;
  toString(): string;
  toJSON(): object;
  validate(value: unknown, path?: string): ValidationResult;
}

export class Model {
  readonly types: TypeRegistry;
  entities: Map<string, Schema>;
  database: object | null;
  order: Set<string>;
  warnings: Array<string>;

  constructor(
    types?: object,
    entities?: Iterable<readonly [string, Definition]>,
    database?: object | null,
  );
  preprocess(): void;
  reorderEntity(name: string): void;
  get dts(): string;
}
