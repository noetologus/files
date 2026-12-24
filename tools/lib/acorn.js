/* Acorn resolver for the standalone gates.
   A checkout from the release zip has no node_modules, so the parser is
   vendored in tools/vendor/acorn.js; a developer tree may still resolve the
   npm copy first. */
"use strict";

const path = require("path");

module.exports = require(path.join(__dirname, "..", "vendor", "acorn.js"));
