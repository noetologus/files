#!/usr/bin/env node
"use strict";
process.argv.push("--check");
const rc = require("./api-map").main();
process.exitCode = rc;
