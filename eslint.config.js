'use strict';

const init = require('eslint-config-metarhia');

module.exports = [
  ...init,
  {
    files: ['metaschema.mjs'],
    languageOptions: { sourceType: 'module' },
  },
  {
    files: ['test/**/*.js'],
    rules: {
      strict: 'off',
    },
  },
];
