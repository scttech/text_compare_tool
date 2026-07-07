/* global QUnit, DiffCore */
"use strict";

// DiffCore is exposed as a browser global by js/diff-core.js.
const Core = (typeof DiffCore !== "undefined")
  ? DiffCore
  : require("../js/diff-core.js"); // allows running under `node --test` too

// End-to-end helper mirroring what the UI does in runCompare():
// text -> lines -> diff -> rows -> stats.
function compare(aText, bText, opts = {}) {
  const linesA = Core.splitLines(aText);
  const linesB = Core.splitLines(bText);
  const result = Core.computeDiff(linesA, linesB, opts);
  const rows = result.tooLarge ? [] : Core.buildRows(result.ops);
  return {
    tooLarge: result.tooLarge,
    ops: result.ops,
    rows,
    stats: Core.computeStats(rows)
  };
}

// Compact string of a row sequence, e.g. "=,-,+,~" for equal/delete/insert/modify.
const ROW_SYMBOLS = { equal: "=", delete: "-", insert: "+", modify: "~" };
const rowShape = (rows) => rows.map((r) => ROW_SYMBOLS[r.type]).join(",");
const opTypes = (ops) => ops.map((o) => o.type);

QUnit.module("escapeHtml", () => {
  QUnit.test("escapes HTML metacharacters", (assert) => {
    assert.equal(Core.escapeHtml("<div>"), "&lt;div&gt;");
    assert.equal(Core.escapeHtml("a & b"), "a &amp; b");
    assert.equal(Core.escapeHtml("x < y && y > z"), "x &lt; y &amp;&amp; y &gt; z");
  });

  QUnit.test("leaves plain text and quotes untouched", (assert) => {
    assert.equal(Core.escapeHtml('say "hi"'), 'say "hi"');
    assert.equal(Core.escapeHtml(""), "");
  });
});

QUnit.module("splitLines", () => {
  QUnit.test("empty input yields an empty array", (assert) => {
    assert.deepEqual(Core.splitLines(""), []);
  });

  QUnit.test("splits on newlines", (assert) => {
    assert.deepEqual(Core.splitLines("a\nb\nc"), ["a", "b", "c"]);
  });

  QUnit.test("drops a single trailing newline", (assert) => {
    assert.deepEqual(Core.splitLines("a\nb\n"), ["a", "b"]);
  });

  QUnit.test("keeps a blank line from a double trailing newline", (assert) => {
    assert.deepEqual(Core.splitLines("a\n\n"), ["a", ""]);
  });

  QUnit.test("normalizes CRLF and lone CR", (assert) => {
    assert.deepEqual(Core.splitLines("a\r\nb\rc"), ["a", "b", "c"]);
  });
});

QUnit.module("normalizeLine", () => {
  QUnit.test("no options is identity", (assert) => {
    assert.equal(Core.normalizeLine("  Hello  World ", {}), "  Hello  World ");
  });

  QUnit.test("ignoreWhitespace collapses runs and trims", (assert) => {
    assert.equal(Core.normalizeLine("  a\t b   c  ", { ignoreWhitespace: true }), "a b c");
  });

  QUnit.test("ignoreCase lowercases", (assert) => {
    assert.equal(Core.normalizeLine("HeLLo", { ignoreCase: true }), "hello");
  });

  QUnit.test("both options combine", (assert) => {
    assert.equal(Core.normalizeLine("  Foo   BAR ", { ignoreWhitespace: true, ignoreCase: true }), "foo bar");
  });
});

QUnit.module("detectLanguage", () => {
  QUnit.test("maps common extensions", (assert) => {
    assert.equal(Core.detectLanguage("app.js"), "javascript");
    assert.equal(Core.detectLanguage("main.py"), "python");
    assert.equal(Core.detectLanguage("index.html"), "xml");
    assert.equal(Core.detectLanguage("styles.css"), "css");
    assert.equal(Core.detectLanguage("data.json"), "json");
  });

  QUnit.test("is case-insensitive and ignores directories", (assert) => {
    assert.equal(Core.detectLanguage("SRC/Main.PY"), "python");
    assert.equal(Core.detectLanguage("C:\\proj\\App.TS"), "typescript");
  });

  QUnit.test("recognizes extensionless special filenames", (assert) => {
    assert.equal(Core.detectLanguage("Dockerfile"), "dockerfile");
    assert.equal(Core.detectLanguage("Makefile"), "makefile");
  });

  QUnit.test("falls back to plaintext", (assert) => {
    assert.equal(Core.detectLanguage("notes"), "plaintext");
    assert.equal(Core.detectLanguage("archive.unknownext"), "plaintext");
    assert.equal(Core.detectLanguage("trailingdot."), "plaintext");
    assert.equal(Core.detectLanguage("readme.txt"), "plaintext");
  });

  QUnit.test("unexpected extensions fall back to plaintext (override candidates)", (assert) => {
    // These detect as plaintext, which is why the UI lets the user override the
    // highlighting language per pane.
    assert.equal(Core.detectLanguage("server.old"), "plaintext");
    assert.equal(Core.detectLanguage("config.orig"), "plaintext");
    assert.equal(Core.detectLanguage("app.js.bak"), "plaintext");
  });
});

QUnit.module("looksBinary", () => {
  const NUL = String.fromCharCode(0);
  const CTRL = String.fromCharCode(1); // a control char with code < 9

  QUnit.test("plain text is not binary", (assert) => {
    assert.false(Core.looksBinary("hello world\nsecond line\n"));
  });

  QUnit.test("empty string is not binary", (assert) => {
    assert.false(Core.looksBinary(""));
  });

  QUnit.test("a NUL byte marks it binary", (assert) => {
    assert.true(Core.looksBinary(`abc${NUL}def`));
  });

  QUnit.test("many control chars mark it binary", (assert) => {
    const junk = CTRL.repeat(100); // 100% suspicious, well over the 2% threshold
    assert.true(Core.looksBinary(junk));
  });

  QUnit.test("occasional tabs/newlines stay text", (assert) => {
    assert.false(Core.looksBinary("col1\tcol2\nval1\tval2\n"));
  });
});

QUnit.module("computeDiff", () => {
  QUnit.test("identical inputs are all equal", (assert) => {
    const r = Core.computeDiff(["a", "b", "c"], ["a", "b", "c"], {});
    assert.false(r.tooLarge);
    assert.deepEqual(opTypes(r.ops), ["equal", "equal", "equal"]);
  });

  QUnit.test("pure insertion", (assert) => {
    const r = Core.computeDiff(["a", "c"], ["a", "b", "c"], {});
    assert.deepEqual(r.ops, [
      { type: "equal", a: 0, b: 0 },
      { type: "insert", a: null, b: 1 },
      { type: "equal", a: 1, b: 2 }
    ]);
  });

  QUnit.test("pure deletion", (assert) => {
    const r = Core.computeDiff(["a", "b", "c"], ["a", "c"], {});
    assert.deepEqual(r.ops, [
      { type: "equal", a: 0, b: 0 },
      { type: "delete", a: 1, b: null },
      { type: "equal", a: 2, b: 1 }
    ]);
  });

  QUnit.test("a changed line is a delete followed by an insert", (assert) => {
    const r = Core.computeDiff(["a", "b", "c"], ["a", "B", "c"], {});
    assert.deepEqual(opTypes(r.ops), ["equal", "delete", "insert", "equal"]);
  });

  QUnit.test("finds the longest common subsequence", (assert) => {
    // LCS of ABCABBA / CBABAC is length 4 (e.g. BABA / CABA).
    const a = "A B C A B B A".split(" ");
    const b = "C B A B A C".split(" ");
    const r = Core.computeDiff(a, b, {});
    const equals = r.ops.filter((o) => o.type === "equal");
    assert.equal(equals.length, 4, "keeps 4 common lines");
  });

  QUnit.test("options feed through to matching (ignoreCase)", (assert) => {
    const same = Core.computeDiff(["Hello"], ["hello"], { ignoreCase: true });
    assert.deepEqual(opTypes(same.ops), ["equal"]);
    const diff = Core.computeDiff(["Hello"], ["hello"], {});
    assert.deepEqual(opTypes(diff.ops), ["delete", "insert"]);
  });

  QUnit.test("flags oversized comparisons instead of running", (assert) => {
    const huge = new Array(Core.MAX_CELLS).fill("x"); // (n+1)*(m+1) far exceeds MAX_CELLS
    const r = Core.computeDiff(huge, huge, {});
    assert.true(r.tooLarge);
    assert.notOk(r.ops, "no ops produced when too large");
  });
});

QUnit.module("buildRows", () => {
  QUnit.test("pairs a delete+insert block into modify rows", (assert) => {
    const { ops } = Core.computeDiff(["a", "b", "c"], ["a", "B", "c"], {});
    const rows = Core.buildRows(ops);
    assert.equal(rowShape(rows), "=,~,=");
    assert.deepEqual(rows[1], { type: "modify", a: 1, b: 1 });
  });

  QUnit.test("uneven blocks leave trailing delete/insert rows", (assert) => {
    // Two lines removed, one added -> one modify + one delete.
    const { ops } = Core.computeDiff(["a", "b", "c", "d"], ["a", "X", "d"], {});
    assert.equal(rowShape(Core.buildRows(ops)), "=,~,-,=");
  });

  QUnit.test("insertion-only block stays insert rows", (assert) => {
    const { ops } = Core.computeDiff(["a", "c"], ["a", "b1", "b2", "c"], {});
    assert.equal(rowShape(Core.buildRows(ops)), "=,+,+,=");
  });
});

QUnit.module("computeStats", () => {
  QUnit.test("counts each row type; modify counts as add and remove", (assert) => {
    const rows = [
      { type: "equal" }, { type: "insert" }, { type: "delete" }, { type: "modify" }
    ];
    assert.deepEqual(Core.computeStats(rows), { added: 2, removed: 2, unchanged: 1 });
  });

  QUnit.test("all-equal yields zero changes", (assert) => {
    assert.deepEqual(
      Core.computeStats([{ type: "equal" }, { type: "equal" }]),
      { added: 0, removed: 0, unchanged: 2 }
    );
  });
});

QUnit.module("comparing source files (end-to-end)", () => {
  QUnit.test("identical files: everything unchanged", (assert) => {
    const src = "function add(a, b) {\n  return a + b;\n}\n";
    const out = compare(src, src);
    assert.deepEqual(out.stats, { added: 0, removed: 0, unchanged: 3 });
    assert.equal(rowShape(out.rows), "=,=,=");
  });

  QUnit.test("one changed line in a JS function", (assert) => {
    const a = "function add(a, b) {\n  return a + b;\n}\n";
    const b = "function add(a, b) {\n  return a - b;\n}\n";
    const out = compare(a, b);
    assert.equal(rowShape(out.rows), "=,~,=");
    assert.deepEqual(out.stats, { added: 1, removed: 1, unchanged: 2 });
  });

  QUnit.test("appending lines to a Python file", (assert) => {
    const a = "def greet(name):\n    print(name)\n";
    const b = "def greet(name):\n    print(name)\n    return name\n";
    const out = compare(a, b);
    assert.equal(rowShape(out.rows), "=,=,+");
    assert.deepEqual(out.stats, { added: 1, removed: 0, unchanged: 2 });
  });

  QUnit.test("removing a line from a config file", (assert) => {
    const a = "host = localhost\nport = 8080\ndebug = true\n";
    const b = "host = localhost\nport = 8080\n";
    const out = compare(a, b);
    assert.equal(rowShape(out.rows), "=,=,-");
    assert.deepEqual(out.stats, { added: 0, removed: 1, unchanged: 2 });
  });

  QUnit.test("reindented code differs by default but matches with ignoreWhitespace", (assert) => {
    const a = "if (x) {\n  doThing();\n}\n";
    const b = "if (x) {\n\t\tdoThing();\n}\n";

    const strict = compare(a, b);
    assert.equal(strict.stats.added + strict.stats.removed, 2, "the reindented line shows as a change");

    const relaxed = compare(a, b, { ignoreWhitespace: true });
    assert.deepEqual(relaxed.stats, { added: 0, removed: 0, unchanged: 3 });
  });

  QUnit.test("case-only rename matches with ignoreCase", (assert) => {
    const a = "let Total = 0;\n";
    const b = "let total = 0;\n";
    assert.equal(compare(a, b).stats.unchanged, 0);
    assert.equal(compare(a, b, { ignoreCase: true }).stats.unchanged, 1);
  });

  QUnit.test("mixed edit: header kept, body rewritten, footer added", (assert) => {
    const a = "# Title\n\nold body line\n";
    const b = "# Title\n\nnew body line\nextra line\n";
    const out = compare(a, b);
    assert.equal(out.stats.unchanged, 2, "title and blank line unchanged");
    assert.equal(out.stats.added, 2, "rewritten body + extra line");
    assert.equal(out.stats.removed, 1, "old body line");
  });
});
