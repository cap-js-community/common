#!/usr/bin/env node
"use strict";

/* eslint-disable no-console */
/* eslint-disable n/no-process-exit */

const commander = require("commander");
const program = new commander.Command();

const packageJSON = require("../package.json");

const { CDSIndexer } = require("../src/cds-indexer");

program
  .version(packageJSON.version, "-v, --version")
  .usage("[options] [roots...]")
  .argument("[roots...]", "Root folders to index (default: derived from cds build tasks or cds roots)");

program.unknownOption = function () {};
program.parse(process.argv);

(async () => {
  try {
    await new CDSIndexer({ roots: program.args }).index();
  } catch (err) {
    console.error(err.message);
    process.exit(-1);
  }
})();
