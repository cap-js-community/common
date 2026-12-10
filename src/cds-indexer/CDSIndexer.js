"use strict";

const fs = require("fs");
const path = require("path");
const cds = require("@sap/cds");

const COMPONENT_NAME = "/cap-js-community-common/cds-indexer";

const INDEX_CDS = "index.cds";
const IGNORE_FILE = ".cdsindexerignore";
const DEFAULT_ROOTS = ["db/", "srv/", "app/"];
const IGNORE_DIRS = ["node_modules", "gen"];

class CDSIndexer {
  constructor(options = {}) {
    this.component = COMPONENT_NAME;
    this.options = options;
    this.rootPath = options.root || process.cwd();
    this.roots = options.roots?.length > 0 ? options.roots : null;
  }

  async index() {
    const roots = this.roots || (await this.findRoots());
    if (roots.length === 0) {
      throw new Error("Could not find root paths to index");
    }
    return await Promise.all(roots.map((root) => this.processRoot(root)));
  }

  async processRoot(root) {
    const { written, folders } = await this.processDirectory(path.resolve(this.rootPath, root));
    const fileCount = folders.reduce((sum, folder) => sum + folder.count, 0);
    if (written) {
      const folderList = folders
        .sort((a, b) => b.count - a.count)
        .map((folder) => {
          const name = path.relative(this.rootPath, folder.name) || ".";
          return folder.count === 0 ? name : `${name}(${folder.count})`;
        })
        .join(", ");
      cds.log(this.component).info(`Processed ${root} with ${fileCount} files in ${folderList}`);
    } else {
      cds.log(this.component).info(`Found no .cds files in ${root}`);
    }
    return { root, written, files: fileCount, folders };
  }

  async processDirectory(dir) {
    const indexPath = path.join(dir, INDEX_CDS);
    if (!(await exists(dir)) || (await exists(path.join(dir, IGNORE_FILE)))) {
      return { written: false, folders: [] };
    }

    let written = false;
    let folders = [];
    let count = 0;
    const entries = [];

    const dirents = await fs.promises.readdir(dir, { withFileTypes: true });
    await Promise.all(
      dirents.map(async (dirent) => {
        if (dirent.isDirectory()) {
          if (IGNORE_DIRS.includes(dirent.name) || dirent.name.startsWith(".")) {
            return;
          }
          const result = await this.processDirectory(path.join(dir, dirent.name));
          if (result.written) {
            written = true;
            entries.push({ name: dirent.name, folder: true });
            folders = folders.concat(result.folders);
          }
        } else if (dirent.isFile()) {
          const name = dirent.name.toLowerCase();
          if (!name.endsWith(".cds") || name === INDEX_CDS) {
            return;
          }
          written = true;
          count++;
          entries.push({ name: dirent.name.slice(0, -4), folder: false });
        }
      }),
    );

    folders.push({ name: dir, count });

    if (written) {
      const content = entries
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((entry) => `using from './${entry.name}${entry.folder ? "/" : ""}';\n`)
        .join("");
      const current = await fs.promises.readFile(indexPath, "utf8").catch(() => null);
      if (current !== content) {
        await fs.promises.writeFile(indexPath, content);
      }
    } else if (await exists(indexPath)) {
      await fs.promises.unlink(indexPath);
    }

    return { written, folders };
  }

  // https://cap.cloud.sap/docs/guides/deployment/custom-builds#build-config
  async findRoots() {
    const tasks = cds.env.build?.tasks;
    if (!Array.isArray(tasks) || tasks.length === 0) {
      const roots = cds.env.roots;
      return Array.isArray(roots) ? roots : DEFAULT_ROOTS;
    }
    const roots = new Set();
    for (const task of tasks) {
      const model = task.options?.model ?? task.model;
      if (!model) {
        continue;
      }
      for (const entry of Array.isArray(model) ? model : [model]) {
        try {
          // Services may be listed without a corresponding directory (e.g. "@sap/cds-mtxs")
          if ((await fs.promises.stat(path.resolve(this.rootPath, entry))).isDirectory()) {
            roots.add(entry);
          }
        } catch {
          // ignore
        }
      }
    }
    return [...roots];
  }
}

async function exists(file) {
  try {
    await fs.promises.access(file);
    return true;
  } catch {
    return false;
  }
}

module.exports = CDSIndexer;
