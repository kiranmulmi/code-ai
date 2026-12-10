// Read-only previews for files the text editor can't show: raw bytes for images and PDFs (with
// a content type by extension), Word documents as HTML and Excel workbooks as tables of text.
import nodePath from 'node:path';
import ExcelJS from 'exceljs';
import mammoth from 'mammoth';
import { LIMITS, type FilePreviewData, type SpreadsheetPreviewSheet } from '@app/shared';
import { ValidationError } from '../../lib/errors.js';

/** Content types for the files sent raw; anything else goes as bytes. */
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  avif: 'image/avif',
  pdf: 'application/pdf',
};

/** The content type to send a file with, by its extension (any case). */
export function contentTypeOf(path: string): string {
  const extension = nodePath.extname(path).slice(1).toLowerCase();
  return CONTENT_TYPES[extension] ?? 'application/octet-stream';
}

/** Links kept in a document preview: web, mail and the document's own anchors. */
const SAFE_HREF = /^(https?:|mailto:|#)/i;

/**
 * Mammoth's HTML with links that could run anything removed (javascript:, file:, ...) and
 * images kept only as embedded data (its default), so the preview never loads from elsewhere.
 * Mammoth escapes `"` in attribute values, so each value ends at the next quote.
 */
export function sanitizeDocumentHtml(html: string): string {
  return html
    .replace(/\shref="([^"]*)"/gi, (whole, value: string) =>
      SAFE_HREF.test(value.trim()) ? whole : '',
    )
    .replace(/\ssrc="([^"]*)"/gi, (whole, value: string) =>
      /^data:image\//i.test(value.trim()) ? whole : '',
    );
}

/** A .docx as sanitized HTML. */
export async function documentPreview(path: string, bytes: Buffer): Promise<FilePreviewData> {
  let html: string;
  try {
    ({ value: html } = await mammoth.convertToHtml({ buffer: bytes }));
  } catch {
    throw new ValidationError(
      `${path} can't be read as a Word document; it may be damaged, password-protected or not really .docx.`,
    );
  }
  return { kind: 'document', path, html: sanitizeDocumentHtml(html) };
}

/** The first bytes of an OLE2 container: encrypted (password-protected) Office files and old .xls. */
function isOleContainer(bytes: Buffer): boolean {
  return bytes.length >= 4 && bytes.readUInt32BE(0) === 0xd0cf11e0;
}

/** Load a workbook, with clear errors for password-protected and damaged files. */
async function loadWorkbook(path: string, bytes: Buffer): Promise<ExcelJS.Workbook> {
  if (isOleContainer(bytes)) {
    throw new ValidationError(
      `${path} is password-protected or an old .xls file with an .xlsx name, so it can't be previewed.`,
    );
  }
  const workbook = new ExcelJS.Workbook();
  try {
    // exceljs types its Buffer as an ArrayBuffer; at run time it takes Node's Buffer.
    await workbook.xlsx.load(bytes as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
  } catch {
    throw new ValidationError(
      `${path} can't be read as an Excel workbook; it may be damaged or not really .xlsx.`,
    );
  }
  return workbook;
}

/** A cell as Excel shows it; error values (#N/A, ...) as their code. */
function cellText(cell: ExcelJS.Cell): string {
  const { value } = cell;
  if (value !== null && typeof value === 'object' && 'error' in value) {
    return String(value.error);
  }
  try {
    return cell.text;
  } catch {
    return '';
  }
}

/** One worksheet from row 1 / column 1, cut to the preview limits. */
function sheetPreview(sheet: ExcelJS.Worksheet): SpreadsheetPreviewSheet {
  const { rowCount, columnCount } = sheet;
  const shownRows = Math.min(rowCount, LIMITS.previewSheetRows);
  const shownColumns = Math.min(columnCount, LIMITS.previewSheetColumns);
  const rows: string[][] = [];
  for (let r = 1; r <= shownRows; r++) {
    const row = sheet.findRow(r);
    const cells: string[] = [];
    for (let c = 1; c <= shownColumns; c++) cells.push(row ? cellText(row.getCell(c)) : '');
    rows.push(cells);
  }
  return {
    name: sheet.name,
    rows,
    rowCount,
    columnCount,
    isTruncated: shownRows < rowCount || shownColumns < columnCount,
  };
}

/** An .xlsx/.xlsm as each sheet's cells, as display text. */
export async function spreadsheetPreview(path: string, bytes: Buffer): Promise<FilePreviewData> {
  const workbook = await loadWorkbook(path, bytes);
  return { kind: 'spreadsheet', path, sheets: workbook.worksheets.map(sheetPreview) };
}
