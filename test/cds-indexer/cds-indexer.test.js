"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");

const { CDSIndexer } = require("../../src/cds-indexer");

let root;

function write(file, content = "") {
  const filePath = path.join(root, file);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
}

function read(file) {
  return fs.readFileSync(path.join(root, file), "utf8");
}

function exists(file) {
  return fs.existsSync(path.join(root, file));
}

describe("CDS Indexer", () => {
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "cds-indexer-"));
    write("db/schema.cds");
    write("db/Common.cds");
    write("db/sub/a.cds");
    write("db/sub/deep/b.cds");
    write("db/sub/readme.md");
    write("db/empty/data.csv");
    write("db/empty/index.cds", "using from './gone';\n");
    write("db/ignored/.cdsindexerignore");
    write("db/ignored/x.cds");
    write("db/node_modules/pkg/y.cds");
    write("srv/service.cds");
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("Index roots", async () => {
    const result = await new CDSIndexer({ root, roots: ["db", "srv", "app"] }).index();
    expect(result.map(({ root, written, files }) => ({ root, written, files }))).toEqual([
      { root: "db", written: true, files: 4 },
      { root: "srv", written: true, files: 1 },
      { root: "app", written: false, files: 0 },
    ]);
    expect(read("db/index.cds")).toBe("using from './Common';\nusing from './schema';\nusing from './sub/';\n");
    expect(read("db/sub/index.cds")).toBe("using from './a';\nusing from './deep/';\n");
    expect(read("db/sub/deep/index.cds")).toBe("using from './b';\n");
    expect(read("srv/index.cds")).toBe("using from './service';\n");
    expect(exists("db/empty/index.cds")).toBe(false);
    expect(exists("db/ignored/index.cds")).toBe(false);
    expect(exists("db/node_modules/index.cds")).toBe(false);
    expect(exists("app/index.cds")).toBe(false);
  });

  it("Re-index is stable and removes stale entries", async () => {
    const indexer = new CDSIndexer({ root, roots: ["db"] });
    await indexer.index();
    fs.rmSync(path.join(root, "db/sub"), { recursive: true });
    await indexer.index();
    expect(read("db/index.cds")).toBe("using from './Common';\nusing from './schema';\n");
  });

  it("Find roots from build tasks", async () => {
    const cds = require("@sap/cds");
    const build = cds.env.build;
    try {
      cds.env.build = {
        tasks: [{ for: "hana", options: { model: ["db", "srv", "@sap/cds-mtxs"] } }, { for: "nodejs" }],
      };
      expect(await new CDSIndexer({ root }).findRoots()).toEqual(["db", "srv"]);
      cds.env.build = { tasks: [] };
      expect(await new CDSIndexer({ root }).findRoots()).toEqual(cds.env.roots);
    } finally {
      cds.env.build = build;
    }
  });

  it("No roots", async () => {
    const indexer = new CDSIndexer({ root });
    indexer.findRoots = async () => [];
    await expect(indexer.index()).rejects.toThrow("Could not find root paths to index");
  });
});
