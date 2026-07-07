// Pure comparison logic, free of any DOM or highlight.js dependency so it can
// be unit-tested in Node and reused by the browser UI (js/script.js).
//
// Loads as a plain <script> in the browser (exposes window.DiffCore) and as a
// CommonJS module under Node (module.exports).

// Determine if the loaded file looks to be binary
// Heuristic: treat text as binary if it contains a NUL byte or an unusually
// high proportion of replacement/control characters in the leading sample.
function looksBinary(text) {
  const sampleLen = Math.min(text.length, 4000);
  if (sampleLen === 0) return false;
  let suspicious = 0;
  for (let i = 0; i < sampleLen; i++) {
    const code = text.codePointAt(i);
    if (code === 0) {
      return true;
    }
    if (code === 0xFFFD || code < 9) {
      suspicious++;
    }
  }
  return suspicious / sampleLen > 0.02;
}

// Normalize line endings and split into lines, dropping a single trailing
// newline so "a\n" and "a" compare as one line.
function splitLines(text) {
  if (text.length === 0) {
    return [];
  }
  let normalized = text.replaceAll("\r\n", "\n").replaceAll("\r", "\n");
  if (normalized.endsWith("\n")) {
    normalized = normalized.slice(0, -1);
  }
  return normalized.split("\n");
}

// Apply options to normalize the line by ignoring things such as 
// whitespace and case
function normalizeLine(line, opts) {
  let out = line;
  if (opts.ignoreWhitespace) {
     out = out.replace(/\s+/g, " ").trim();
  }
  if (opts.ignoreCase) {
     out = out.toLowerCase();
  }
  return out;
}

// Escape the HTML
function escapeHtml(s) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

// Tally rows the way the stat bar reports them: a "modify" row counts as both
// an addition and a removal.
function computeStats(rows) {
  let added = 0;
  let removed = 0;
  let unchanged = 0;
  for (const { type } of rows) {
    switch (type) {
      case "equal":
        unchanged++;
        break;
      case "insert":
        added++;
        break;
      case "delete":
        removed++;
        break;
      case "modify":
        added++;
        removed++;
        break;
    }
  }
  return { added, removed, unchanged };
}

// Consume a run of non-equal ops starting at `start`, splitting them into the
// deleted line indices (from A) and inserted line indices (from B). Returns the
// two lists plus `next`, the index of the first op past the run.
const collectDeletesAndInserts = (ops, start) => {
  const deletes = [];
  const inserts = [];
  let i = start;
  while (i < ops.length && ops[i].type !== "equal") {
    if (ops[i].type === "delete") {
      deletes.push(ops[i].a);
    } else {
      inserts.push(ops[i].b);
    }
    i++;
  }
  return { deletes, inserts, next: i };
};

// Build a single aligned row from an optional deleted index (a) and inserted
// index (b): both present -> modify, only one present -> delete or insert.
const pairRow = (a, b) => {
  if (a !== null && b !== null) {
    return { type: "modify", a, b };
  }
  if (a !== null) {
    return { type: "delete", a, b: null };
  }
  return { type: "insert", a: null, b };
};

// Build the LCS length table for the normalized line arrays `na`/`nb`. The
// table is an (n+1)x(m+1) grid stored row-major with stride `width` (= m + 1);
// dp[i*width + j] holds the LCS length of na[i:] and nb[j:], filled bottom-up.
const buildLcsTable = (na, nb, width) => {
  const n = na.length;
  const m = nb.length;
  const dp = new Int32Array((n + 1) * width);
  for (let ii = n - 1; ii >= 0; ii--) {
    for (let jj = m - 1; jj >= 0; jj--) {
      const here = ii * width + jj;
      if (na[ii] === nb[jj]) {
        dp[here] = dp[(ii + 1) * width + (jj + 1)] + 1;
      } else {
        const down = dp[(ii + 1) * width + jj];
        const right = dp[ii * width + (jj + 1)];
        dp[here] = Math.max(down, right);
      }
    }
  }
  return dp;
};

// Walk the filled LCS table from the top-left corner, emitting equal / delete /
// insert ops. On a tie between the two directions it prefers a deletion, which
// matches the way computeDiff fills the table. `na`/`nb` are the normalized
// line arrays; `dp` is the (n+1)x(m+1) table stored row-major with `width`.
const backtrackOps = (na, nb, dp, width) => {
  const n = na.length;
  const m = nb.length;
  const ops = [];
  let x = 0;
  let y = 0;
  while (x < n && y < m) {
    if (na[x] === nb[y]) {
      ops.push({ type: "equal", a: x, b: y });
      x++;
      y++;
    } else if (dp[(x + 1) * width + y] >= dp[x * width + (y + 1)]) {
      ops.push({ type: "delete", a: x, b: null });
      x++;
    } else {
      ops.push({ type: "insert", a: null, b: y });
      y++;
    }
  }
  while (x < n) {
    ops.push({ type: "delete", a: x++, b: null });
  }
  while (y < m) {
    ops.push({ type: "insert", a: null, b: y++ });
  }
  return ops;
};

// Collapse runs of delete/insert ops into aligned rows, pairing a deletion
// with an insertion into a "modify" row where possible.
function buildRows(ops) {
  const rows = [];
  let i = 0;
  while (i < ops.length) {
    if (ops[i].type === "equal") {
      rows.push({ type: "equal", a: ops[i].a, b: ops[i].b });
      i++;
      continue;
    }

    const { deletes, inserts, next } = collectDeletesAndInserts(ops, i);
    i = next;

    const max = Math.max(deletes.length, inserts.length);
    for (let k = 0; k < max; k++) {
      const a = k < deletes.length ? deletes[k] : null;
      const b = k < inserts.length ? inserts[k] : null;
      rows.push(pairRow(a, b));
    }
  }
  return rows;
}

(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.DiffCore = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const EXT_LANG = {
    js: "javascript", jsx: "javascript", mjs: "javascript", cjs: "javascript",
    ts: "typescript", tsx: "typescript",
    py: "python", pyw: "python",
    rb: "ruby", java: "java", kt: "kotlin", kts: "kotlin",
    c: "c", h: "c", cpp: "cpp", cc: "cpp", cxx: "cpp", hpp: "cpp",
    cs: "csharp", go: "go", rs: "rust", php: "php", swift: "swift",
    scala: "scala", sh: "bash", bash: "bash", zsh: "bash",
    ps1: "powershell", sql: "sql",
    html: "xml", htm: "xml", xml: "xml", xhtml: "xml", svg: "xml",
    css: "css", scss: "scss", less: "less",
    json: "json", yaml: "yaml", yml: "yaml",
    md: "markdown", markdown: "markdown",
    dockerfile: "dockerfile", makefile: "makefile",
    pl: "perl", pm: "perl", lua: "lua", r: "r",
    vb: "vbnet", dart: "dart", ex: "elixir", exs: "elixir",
    erl: "erlang", clj: "clojure", cljs: "clojure",
    hs: "haskell", jl: "julia", groovy: "groovy", gradle: "groovy",
    toml: "ini", ini: "ini", cfg: "ini", conf: "ini",
    graphql: "graphql", gql: "graphql", proto: "protobuf",
    diff: "diff", patch: "diff", tex: "latex", vue: "xml",
    coffee: "coffeescript", asm: "x86asm", s: "x86asm",
    csv: "plaintext", txt: "plaintext", log: "plaintext"
  };

  function detectLanguage(filename) {
    const base = filename.split(/[\\/]/).pop().toLowerCase();
    if (base === "dockerfile") return "dockerfile";
    if (base === "makefile") return "makefile";
    const dot = base.lastIndexOf(".");
    if (dot === -1 || dot === base.length - 1) return "plaintext";
    const ext = base.slice(dot + 1);
    return EXT_LANG[ext] || "plaintext";
  }

  const MAX_CELLS = 20000000;

  // Longest-common-subsequence diff. Returns { tooLarge: true } when the DP
  // table would exceed MAX_CELLS, otherwise { tooLarge: false, ops: [...] }
  // where each op is { type: "equal"|"delete"|"insert", a, b }.
  function computeDiff(linesA, linesB, opts) {
    const n = linesA.length;
    const m = linesB.length;
    if ((n + 1) * (m + 1) > MAX_CELLS) {
      return { tooLarge: true };
    }

    const na = linesA.map((line) => normalizeLine(line, opts));
    const nb = linesB.map((line) => normalizeLine(line, opts));

    const width = m + 1;
    const dp = buildLcsTable(na, nb, width);
    const ops = backtrackOps(na, nb, dp, width);

    return { tooLarge: false, ops };
  }


  return {
    looksBinary,
    splitLines,
    normalizeLine,
    detectLanguage,
    escapeHtml,
    computeDiff,
    buildRows,
    computeStats,
    EXT_LANG,
    MAX_CELLS
  };
});
