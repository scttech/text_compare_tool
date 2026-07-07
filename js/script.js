(function () {
  "use strict";

  // Pure comparison logic lives in js/diff-core.js (loaded first).
  const Core = window.DiffCore;

  const state = { textA: null, textB: null, nameA: "", nameB: "", binaryA: false, binaryB: false };

  const els = {
    fileA: document.getElementById("fileA"),
    fileB: document.getElementById("fileB"),
    dzA: document.getElementById("dropzoneA"),
    dzB: document.getElementById("dropzoneB"),
    nameA: document.getElementById("nameA"),
    nameB: document.getElementById("nameB"),
    compareBtn: document.getElementById("compareBtn"),
    optWhitespace: document.getElementById("optWhitespace"),
    optCase: document.getElementById("optCase"),
    statbar: document.getElementById("statbar"),
    statNames: document.getElementById("statNames"),
    statAdded: document.getElementById("statAdded"),
    statRemoved: document.getElementById("statRemoved"),
    statUnchanged: document.getElementById("statUnchanged"),
    emptyState: document.getElementById("emptyState"),
    diffPanel: document.getElementById("diffPanel"),
    diffBody: document.getElementById("diffBody"),
    headA: document.getElementById("headA"),
    headB: document.getElementById("headB"),
    langSelectA: document.getElementById("langSelectA"),
    langSelectB: document.getElementById("langSelectB"),
    binaryWarning: document.getElementById("binaryWarning"),
    binaryWarningText: document.getElementById("binaryWarningText")
  };

  // Populate both language pickers with every language the detector knows about,
  // plus plaintext, sorted alphabetically. Done once at startup.
  function populateLanguageOptions() {
    const langs = [...new Set([...Object.values(Core.EXT_LANG), "plaintext"])]
      .sort((a, b) => a.localeCompare(b));
    const optionsHtml = langs
      .map((lang) => `<option value="${lang}">${lang}</option>`)
      .join("");
    els.langSelectA.innerHTML = optionsHtml;
    els.langSelectB.innerHTML = optionsHtml;
  }
  populateLanguageOptions();

  // The most recent comparison, kept so a language change can re-highlight
  // without recomputing the diff. null until the first compare.
  let lastCompare = null;

  function maybeEnableCompare() {
    els.compareBtn.disabled = !(state.textA !== null && state.textB !== null);
  }

  function updateBinaryWarning() {
    const { binaryA, binaryB, nameA, nameB } = state;
    if (!binaryA && !binaryB) {
      els.binaryWarning.classList.remove("visible");
      return;
    }
    let text;
    if (binaryA && binaryB) {
      text = "Both files look binary, not text. Comparison may be unreliable.";
    } else {
      const which = binaryA ? `A (${nameA})` : `B (${nameB})`;
      text = `File ${which} looks binary, not text. Comparison may be unreliable.`;
    }
    els.binaryWarningText.textContent = text;
    els.binaryWarning.classList.add("visible");
  }

  function setupDropzone(zone, input, onLoaded, nameEl) {
    async function handleFile(file) {
      if (!file) return;
      try {
        const text = await file.text();
        onLoaded(text, file.name, Core.looksBinary(text));
        nameEl.textContent = file.name;
        nameEl.classList.remove("placeholder");
        zone.classList.add("has-file");
        maybeEnableCompare();
        updateBinaryWarning();
      } catch {
        nameEl.textContent = "Could not read that file";
        nameEl.classList.add("placeholder");
      }
    }

    input.addEventListener("change", () => handleFile(input.files?.[0]));

    zone.addEventListener("dragover", (e) => {
      e.preventDefault();
      zone.classList.add("dragover");
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("dragover"));
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      zone.classList.remove("dragover");
      handleFile(e.dataTransfer.files?.[0]);
    });
  }

  setupDropzone(els.dzA, els.fileA, (text, name, isBinary) => {
    state.textA = text;
    state.nameA = name;
    state.binaryA = isBinary;
  }, els.nameA);

  setupDropzone(els.dzB, els.fileB, (text, name, isBinary) => {
    state.textB = text;
    state.nameB = name;
    state.binaryB = isBinary;
  }, els.nameB);

  const hljsReady = window.hljs !== undefined;

  function highlightLine(line, lang) {
    if (!hljsReady || lang === "plaintext" || !window.hljs.getLanguage(lang)) {
      return Core.escapeHtml(line);
    }
    try {
      return window.hljs.highlight(line, { language: lang, ignoreIllegals: true }).value;
    } catch {
      return Core.escapeHtml(line);
    }
  }

  const FOLD_THRESHOLD = 6;
  let foldCounter = 0;

  function equalRowHtml(row, linesA, linesB, langA, langB) {
    const textA = highlightLine(linesA[row.a], langA);
    const textB = highlightLine(linesB[row.b], langB);
    return (
      '<tr class="row-equal">' +
      `<td class="num left">${row.a + 1}</td>` +
      `<td class="content left divider-left"><span class="prefix">&nbsp;</span>${textA}</td>` +
      `<td class="num right">${row.b + 1}</td>` +
      `<td class="content right"><span class="prefix">&nbsp;</span>${textB}</td>` +
      "</tr>"
    );
  }

  function changeRowHtml(row, linesA, linesB, langA, langB) {
    const leftNum = row.a !== null ? row.a + 1 : "";
    const rightNum = row.b !== null ? row.b + 1 : "";
    const leftText = row.a !== null ? highlightLine(linesA[row.a], langA) : "";
    const rightText = row.b !== null ? highlightLine(linesB[row.b], langB) : "";

    const rowClass = `row-${row.type}`;
    const leftBlank = row.a === null ? " row-blank" : "";
    const rightBlank = row.b === null ? " row-blank" : "";

    const leftCell = row.a !== null ? `<span class="prefix">-</span>${leftText}` : "";
    const rightCell = row.b !== null ? `<span class="prefix">+</span>${rightText}` : "";

    return (
      `<tr class="${rowClass}">` +
      `<td class="num left${row.a === null ? " blank" : ""}">${leftNum}</td>` +
      `<td class="content left divider-left${leftBlank}">${leftCell}</td>` +
      `<td class="num right${row.b === null ? " blank" : ""}">${rightNum}</td>` +
      `<td class="content right${rightBlank}">${rightCell}</td>` +
      "</tr>"
    );
  }

  function foldRowHtml(id, count, hiddenHtml) {
    const label = `${count} ${count === 1 ? "unchanged line" : "unchanged lines"}`;
    return (
      `<tr class="fold-row" data-fold="${id}" data-state="closed">` +
      '<td colspan="4">' +
      `<div class="fold-marker" data-toggle="${id}">` +
      '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.6">' +
      '<path d="M2 1l6 4-6 4" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      `<span>... ${label} ...</span>` +
      "</div>" +
      `<table class="diff-table" style="display:none;" data-hidden-table="${id}">` +
      '<colgroup><col class="colnum"><col><col class="colnum"><col></colgroup>' +
      `<tbody>${hiddenHtml}</tbody>` +
      "</table>" +
      "</td></tr>"
    );
  }

  function renderRows(rows, linesA, linesB, langA, langB) {
    const equalRow = (row) => equalRowHtml(row, linesA, linesB, langA, langB);
    let html = "";
    let i = 0;

    while (i < rows.length) {
      if (rows[i].type !== "equal") {
        html += changeRowHtml(rows[i], linesA, linesB, langA, langB);
        i++;
        continue;
      }

      const start = i;
      while (i < rows.length && rows[i].type === "equal") i++;
      const run = rows.slice(start, i);

      if (run.length > FOLD_THRESHOLD) {
        const headKeep = 2;
        const tailKeep = 2;
        const head = run.slice(0, headKeep);
        const hidden = run.slice(headKeep, run.length - tailKeep);
        const tail = run.slice(run.length - tailKeep);
        const foldId = `fold${foldCounter++}`;

        html += head.map(equalRow).join("");
        html += foldRowHtml(foldId, hidden.length, hidden.map(equalRow).join(""));
        html += tail.map(equalRow).join("");
      } else {
        html += run.map(equalRow).join("");
      }
    }
    return html;
  }

  els.diffBody.addEventListener("click", (e) => {
    const marker = e.target.closest?.("[data-toggle]");
    if (!marker) return;
    const id = marker.dataset.toggle;
    const hiddenTable = els.diffBody.querySelector(`[data-hidden-table="${id}"]`);
    const row = marker.closest("tr");
    const isOpen = row.dataset.state === "open";
    hiddenTable.style.display = isOpen ? "none" : "table";
    row.dataset.state = isOpen ? "closed" : "open";
    marker.classList.toggle("open", !isOpen);
  });

  // Re-render the diff body using whatever languages the pickers currently show.
  // Cheap enough to run on every language change since the diff is already known.
  function renderDiffBody() {
    if (!lastCompare) return;
    const { rows, linesA, linesB } = lastCompare;
    els.diffBody.innerHTML = renderRows(rows, linesA, linesB, els.langSelectA.value, els.langSelectB.value);
  }

  els.langSelectA.addEventListener("change", renderDiffBody);
  els.langSelectB.addEventListener("change", renderDiffBody);

  function runCompare() {
    const linesA = Core.splitLines(state.textA);
    const linesB = Core.splitLines(state.textB);
    const opts = {
      ignoreWhitespace: els.optWhitespace.checked,
      ignoreCase: els.optCase.checked
    };

    const result = Core.computeDiff(linesA, linesB, opts);

    if (result.tooLarge) {
      els.emptyState.textContent = "These files are too large to compare in the browser. Try smaller files.";
      els.emptyState.style.display = "block";
      els.diffPanel.classList.remove("visible");
      els.statbar.classList.remove("visible");
      return;
    }

    const rows = Core.buildRows(result.ops);
    const stats = Core.computeStats(rows);

    els.statAdded.textContent = stats.added;
    els.statRemoved.textContent = stats.removed;
    els.statUnchanged.textContent = stats.unchanged;
    els.statNames.textContent = `${state.nameA}  vs  ${state.nameB}`;
    els.statbar.classList.add("visible");

    els.headA.textContent = state.nameA;
    els.headB.textContent = state.nameB;
    // Seed the pickers with the auto-detected language; the user can override.
    els.langSelectA.value = Core.detectLanguage(state.nameA);
    els.langSelectB.value = Core.detectLanguage(state.nameB);

    lastCompare = { rows, linesA, linesB };
    renderDiffBody();

    els.emptyState.style.display = "none";
    els.diffPanel.classList.add("visible");
  }

  els.compareBtn.addEventListener("click", runCompare);
})();
