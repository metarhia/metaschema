'use strict';

// Resolve the generated './metautil.js' import in an npm installation.
// Static deployments serve Metautil's browser module at that URL.
module.exports = require('metautil');
