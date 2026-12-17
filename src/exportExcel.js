/**
 * Excel export for Cerebrum paper lists.
 *
 * Plain JS module — no React, no JSX — so it can be lazy-loaded by the app
 * (`await import("./exportExcel.js")`) without dragging exceljs into the main
 * bundle, and so it can be unit-tested in plain node.
 *
 * `exportPapersToExcel(papers, opts)` builds a real .xlsx of the first 20
 * papers: Cerebrum logo (when a DOM is available), title + subtitle rows, a
 * styled header, one row per paper with a real hyperlink cell, frozen panes
 * and an autofilter. `buildPapersWorkbook(papers, opts)` exposes the workbook
 * itself for tests and non-download consumers.
 *
 * Paper shape: { title, authors, authorsFull, journal, year, url, doi, citations, abstract }.
 * The Abstract column carries the record summary when it has one
 * (Dec 17 2026, afternoon Lane E), the same text the RIS, BibTeX,
 * CSV, and Zotero writers already carry. Only a real string counts,
 * so a crafted record cannot export an object as text.
 * `authors` is normally a pre-joined string but an array is tolerated.
 * The Authors cell prefers `authorsFull` (the full list the server
 * serves since 2026-11-06) over the display string in `authors`.
 * Every field is optional. opts.stances, when passed, is an array of
 * stance words parallel to the papers (2026-10-19, S2 / M18).
 */

import ExcelJS from "exceljs";
import { citationAuthorNames } from "./citationExport.js";

const MAX_PAPERS = 20;
const DEFAULT_FILENAME = "cerebrum-papers.xlsx";
const DEFAULT_TITLE = "Cerebrum: Top papers";
const DEFAULT_ACCENT = "#475569"; // slate; the app passes the user's accent via opts.accent

/* 2026-10-19 (S2 / M18): the sheet gains DOI, citation count and
   stance columns. Stance words arrive via opts.stances, a plain array
   parallel to the papers, so this module stays free of app state. */
const COLUMNS = [
  { key: "n", header: "#", width: 5 },
  { key: "title", header: "Title", width: 62 },
  { key: "authors", header: "Authors", width: 42 },
  { key: "journal", header: "Journal", width: 30 },
  { key: "year", header: "Year", width: 9 },
  { key: "doi", header: "DOI", width: 30 },
  { key: "citations", header: "Citations", width: 11 },
  { key: "stance", header: "Stance", width: 13 },
  { key: "link", header: "Link", width: 11 },
  { key: "abstract", header: "Abstract", width: 80 },
];

/* One typeface for the whole workbook: Inter, the app's own face. */
const FONT_NAME = "Inter";

/* Only http(s) URLs become hyperlinks — a javascript: or data: URL in a
   paper record must never turn into a clickable cell. */
function safeHttpUrl(url) {
  if (typeof url !== "string") return null;
  const t = url.trim();
  return /^https?:\/\/[^\s]+$/i.test(t) ? t : null;
}

function cleanText(v) {
  if (v === null || v === undefined) return "";
  return String(v).replace(/\s+/g, " ").trim();
}

/* The Authors cell goes through citationAuthorNames (2026-12-16),
   the same reader the citation writers use, so a stored shredded
   list like "Doe, Jane, Smith, John" leaves as "Jane Doe, John
   Smith" here too instead of verbatim, and a trailing et al. is
   treated as the marker it is. A value that is neither a string
   nor a list of strings is dropped before the reader sees it, so
   an object in authorsFull can never print as [object Object]. */
function authorsText(paper) {
  const readable = (v) => (typeof v === "string" ? v
    : Array.isArray(v) ? v.filter((x) => typeof x === "string")
    : undefined);
  return cleanText(citationAuthorNames({
    authorsFull: readable(paper.authorsFull),
    allAuthors: readable(paper.allAuthors),
    authors: readable(paper.authors),
  }).join(", "));
}

function accentArgb(accent) {
  const m = typeof accent === "string" && accent.match(/^#([0-9a-f]{6})$/i);
  const hex = m ? m[1] : DEFAULT_ACCENT.slice(1);
  return "FF" + hex.toUpperCase();
}

/* A pale tint of the active accent for the banded rows, mixed toward
   white so the sheet's fills all come from the one accent (M18). */
function accentTintArgb(accent) {
  const m = typeof accent === "string" && accent.match(/^#([0-9a-f]{6})$/i);
  const hex = m ? m[1] : DEFAULT_ACCENT.slice(1);
  const mix = (i) => {
    const v = parseInt(hex.slice(i, i + 2), 16);
    return Math.round(v + (255 - v) * 0.92).toString(16).padStart(2, "0").toUpperCase();
  };
  return "FF" + mix(0) + mix(2) + mix(4);
}

/* A paper's DOI as the bare identifier, or null. Same normalization
   the app applies everywhere: strip a doi.org prefix and trailing
   punctuation, then require the 10.registrant shape. */
function normalizeDoi(raw) {
  const v = String(raw || "")
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").replace(/\/+$/, "").trim().replace(/[.,;:!?)\]]+$/, "");
  return /^10\.\d{4,9}\//.test(v) ? v : null;
}

function doiOf(paper) {
  const fromField = normalizeDoi((paper && (paper.doi || paper.DOI)) || "");
  if (fromField) return fromField;
  /* Backstop (2026-11-06, exports fix): records saved before the
     server served a doi field carry the DOI only inside a doi.org
     URL; mine it rather than ship an empty DOI cell. */
  const m = String((paper && paper.url) || "").match(/doi\.org\/(.+)$/i);
  return m && m[1] ? normalizeDoi(m[1]) : null;
}

/* The logo's intrinsic aspect ratio, from its viewBox or its
   width/height attributes. Square when nothing readable is present. */
function svgAspect(svgMarkup) {
  if (typeof svgMarkup !== "string") return 1;
  const vb = svgMarkup.match(/viewBox\s*=\s*"([-\d.\s]+)"/);
  if (vb) {
    const p = vb[1].trim().split(/\s+/).map(Number);
    if (p.length === 4 && p[2] > 0 && p[3] > 0) return p[2] / p[3];
  }
  const w = svgMarkup.match(/\bwidth\s*=\s*"(\d+(?:\.\d+)?)"/);
  const h = svgMarkup.match(/\bheight\s*=\s*"(\d+(?:\.\d+)?)"/);
  if (w && h && Number(h[1]) > 0) return Number(w[1]) / Number(h[1]);
  return 1;
}

/* Render an SVG markup string to a PNG buffer via canvas. DOM-only: callers
   in non-DOM environments (node tests, SSR) get null and skip the logo
   rather than crashing. The SVG is rasterized at 2x for crisp print. */
async function svgToPngBuffer(svgMarkup, cssWidth, cssHeight) {
  if (typeof document === "undefined") return null;
  if (typeof svgMarkup !== "string" || !svgMarkup.includes("<svg")) return null;
  try {
    let svg = svgMarkup;
    if (!/width=/.test(svg)) svg = svg.replace(/<svg\b/, `<svg width="${cssWidth}" height="${cssHeight}"`);
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("logo image failed to decode"));
        el.src = url;
      });
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(cssWidth * scale);
      canvas.height = Math.round(cssHeight * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      /* Letterboxed, never squeezed (2026-10-19, S2 / M18): the mark
         is square and the slot is wide, so the old full box draw
         stretched it flat. Fit inside the box at the mark's own
         aspect, centered, with the rest of the box left empty. */
      const aspect = svgAspect(svg);
      let dw = cssWidth, dh = cssWidth / aspect;
      if (dh > cssHeight) { dh = cssHeight; dw = cssHeight * aspect; }
      ctx.drawImage(img, ((cssWidth - dw) / 2) * scale, ((cssHeight - dh) / 2) * scale, dw * scale, dh * scale);
      const out = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!out) return null;
      return await out.arrayBuffer();
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null; // a broken logo must never break the export
  }
}

/**
 * Build the workbook. Pure apart from the optional logo rasterization
 * (skipped automatically outside a DOM).
 */
export async function buildPapersWorkbook(papers, opts = {}) {
  const list = Array.isArray(papers) ? papers.slice(0, MAX_PAPERS) : [];
  const title = typeof opts.title === "string" && opts.title ? opts.title : DEFAULT_TITLE;
  const subtitle =
    typeof opts.subtitle === "string" && opts.subtitle
      ? opts.subtitle
      : `Exported from Cerebrum · ${new Date().toLocaleDateString()}`;
  const headerFill = accentArgb(opts.accent);
  const bandFill = accentTintArgb(opts.accent);
  const stances = Array.isArray(opts.stances) ? opts.stances : [];

  const wb = new ExcelJS.Workbook();
  wb.creator = "Cerebrum";
  wb.created = new Date();
  const ws = wb.addWorksheet("Top papers", {
    views: [{ state: "frozen", ySplit: 5, xSplit: 0 }],
  });

  /* ── Logo row ── */
  ws.getRow(1).height = 46;
  const logoPng = await svgToPngBuffer(opts.logoSvg, 168, 40);
  if (logoPng) {
    const imageId = wb.addImage({ buffer: logoPng, extension: "png" });
    // tl is 0-indexed; the image floats over A1:E1.
    ws.addImage(imageId, { tl: { col: 0, row: 0 }, ext: { width: 168, height: 40 } });
  }

  /* ── Title / subtitle ── */
  ws.mergeCells("A2:J2");
  const titleCell = ws.getCell("A2");
  titleCell.value = title;
  titleCell.font = { name: FONT_NAME, size: 16, bold: true, color: { argb: "FF1F2937" } };
  titleCell.alignment = { vertical: "middle" };
  ws.getRow(2).height = 28;

  ws.mergeCells("A3:J3");
  const subCell = ws.getCell("A3");
  subCell.value = subtitle;
  subCell.font = { name: FONT_NAME, size: 10, color: { argb: "FF6B7280" } };
  subCell.alignment = { vertical: "middle" };
  ws.getRow(3).height = 18;

  ws.getRow(4).height = 8; // breathing room before the header

  /* ── Header row (row 5) ── */
  const headerRow = ws.getRow(5);
  COLUMNS.forEach((c, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = c.header;
    cell.font = { name: FONT_NAME, bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: headerFill } };
    cell.alignment = { vertical: "center", horizontal: i === 0 ? "center" : "left" };
    cell.border = {
      bottom: { style: "thin", color: { argb: "FF000000" } },
    };
  });
  ws.columns = COLUMNS.map((c) => ({ width: c.width }));
  ws.autoFilter = "A5:J5";
  headerRow.height = 20;

  /* ── Paper rows ── */
  const bodyFont = { name: FONT_NAME, size: 11 };
  list.forEach((p, idx) => {
    const paper = p && typeof p === "object" ? p : {};
    const row = ws.getRow(6 + idx);
    const url = safeHttpUrl(paper.url);

    row.getCell(1).value = idx + 1;
    row.getCell(1).alignment = { vertical: "center", horizontal: "center" };

    row.getCell(2).value = cleanText(paper.title) || "Untitled";
    row.getCell(2).alignment = { vertical: "center", wrapText: true };

    row.getCell(3).value = authorsText(paper);
    row.getCell(3).alignment = { vertical: "center", wrapText: true };

    row.getCell(4).value = cleanText(paper.journal);
    row.getCell(4).alignment = { vertical: "center", wrapText: true };

    const year = cleanText(paper.year);
    row.getCell(5).value = year;
    row.getCell(5).alignment = { vertical: "center", horizontal: "center" };

    const doi = doiOf(paper);
    const doiCell = row.getCell(6);
    if (doi) {
      doiCell.value = { text: doi, hyperlink: "https://doi.org/" + doi };
      doiCell.font = { ...bodyFont, color: { argb: headerFill }, underline: true };
    }
    doiCell.alignment = { vertical: "center", wrapText: true };

    const citeCell = row.getCell(7);
    if (typeof paper.citations === "number" && Number.isFinite(paper.citations)) {
      citeCell.value = paper.citations;
    }
    citeCell.alignment = { vertical: "center", horizontal: "center" };

    row.getCell(8).value = cleanText(stances[idx]);
    row.getCell(8).alignment = { vertical: "center", horizontal: "center" };

    const linkCell = row.getCell(9);
    if (url) {
      linkCell.value = { text: "Open", hyperlink: url };
      linkCell.font = { ...bodyFont, color: { argb: headerFill }, underline: true };
    }
    linkCell.alignment = { vertical: "center", horizontal: "center" };

    const abstractCell = row.getCell(10);
    abstractCell.value = typeof paper.abstract === "string" ? cleanText(paper.abstract) : "";
    abstractCell.alignment = { vertical: "center", wrapText: true };

    row.height = 30;
    row.eachCell((cell) => {
      if (!cell.font || !cell.font.name) cell.font = { ...bodyFont, ...(cell.font || {}) };
      if (idx % 2 === 1) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bandFill } };
      }
    });
  });

  return { workbook: wb, count: list.length };
}

/**
 * Build the workbook and trigger an in-browser download.
 * opts: { title, subtitle, filename, logoSvg, accent } — all optional.
 * Returns { count, filename }.
 */
export async function exportPapersToExcel(papers, opts = {}) {
  const filename =
    typeof opts.filename === "string" && opts.filename.trim()
      ? opts.filename.trim()
      : DEFAULT_FILENAME;
  const { workbook, count } = await buildPapersWorkbook(papers, opts);
  const buffer = await workbook.xlsx.writeBuffer();

  // Node / non-DOM callers (tests): no download, just the result.
  if (typeof document !== "undefined") {
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    try {
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }
  }

  return { count, filename };
}
