// Excel workbooks (.xlsx/.xlsm) as compact text for the model: an overview of the sheets, then
// each sheet as CSV, cut to a character budget with a note on where to continue. Used by
// read_file and read_attachment; write_spreadsheet loads workbooks with `loadWorkbook` too.
// .xls and .ods can't be read (exceljs doesn't support them): `unsupportedSpreadsheetNote`.
import ExcelJS from 'exceljs';
import { fileExtension } from '@app/shared';

/** Longer cell values are cut: a few long notes would crowd out the table. */
const MAX_CELL_CHARS = 200;

/** Read with exceljs. Old .xls and OpenDocument .ods get a note instead. */
export const READABLE_SPREADSHEETS: ReadonlySet<string> = new Set(['xlsx', 'xlsm']);

/** Excel's own limits on a sheet name. */
const MAX_SHEET_NAME = 31;
const BAD_SHEET_NAME = /[:\\/?*[\]]/;

/**
 * For a workbook format that can't be read (.xls, .ods): how to get an .xlsx instead. Null for
 * every other file. `attached`: the file is a chat attachment, so it must be saved first.
 */
export function unsupportedSpreadsheetNote(name: string, attached = false): string | null {
  const extension = fileExtension(name);
  if (extension !== 'xls' && extension !== 'ods') return null;
  const kind = extension === 'xls' ? 'an old-format Excel (.xls)' : 'an OpenDocument (.ods)';
  const first = attached ? 'copy it into the workspace with save_attachment, then ' : '';
  return `"${name}" is ${kind} workbook, which can't be read directly. To read it, ${first}convert it to .xlsx with run_command if LibreOffice is installed (soffice --headless --convert-to xlsx --outdir <folder> <file>) and read the .xlsx; otherwise ask the user to save it as .xlsx. Don't try other ways to parse it.`;
}

/** The first bytes of an OLE2 container: encrypted (password-protected) Office files and old .xls. */
function isOleContainer(bytes: Buffer): boolean {
  return bytes.length >= 4 && bytes.readUInt32BE(0) === 0xd0cf11e0;
}

/** Load a workbook, with clear errors for password-protected and damaged files. */
export async function loadWorkbook(bytes: Buffer, name: string): Promise<ExcelJS.Workbook> {
  if (isOleContainer(bytes)) {
    throw new Error(
      `"${name}" is password-protected (encrypted) or an old .xls file with an .xlsx name, so it can't be read. Ask the user for an unprotected .xlsx copy.`,
    );
  }
  const workbook = new ExcelJS.Workbook();
  try {
    // exceljs types its Buffer as an ArrayBuffer; at run time it takes Node's Buffer.
    await workbook.xlsx.load(bytes as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `"${name}" can't be read as an Excel workbook; it may be damaged or not really .xlsx (${reason.slice(0, 200)}).`,
      { cause: error },
    );
  }
  return workbook;
}

/** Excel's column letters: 1 → A, 28 → AB. */
export function columnLetters(column: number): string {
  let letters = '';
  for (let n = column; n > 0; n = Math.floor((n - 1) / 26)) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  }
  return letters;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function formatDate(date: Date): string {
  if (Number.isNaN(date.getTime())) return '';
  const iso = date.toISOString();
  return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso.replace('.000Z', 'Z');
}

/** A plain value (or a formula's cached result) as text. */
function plainText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(Number(value.toPrecision(15)));
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'string') return value;
  if (value instanceof Date) return formatDate(value);
  if (isObject(value)) {
    if (typeof value.error === 'string') return value.error;
    if (Array.isArray(value.richText)) {
      return value.richText.map((part) => (isObject(part) ? String(part.text ?? '') : '')).join('');
    }
    if ('text' in value) return plainText(value.text); // hyperlinks: the text shown
  }
  return '';
}

function cellText(cell: ExcelJS.Cell): string {
  if (cell.type === ExcelJS.ValueType.Merge) return ''; // shown once, in the merge's first cell
  const value: unknown = cell.value;
  let text: string;
  if (isObject(value) && ('formula' in value || 'sharedFormula' in value)) {
    const formula =
      cell.formula || (typeof value.sharedFormula === 'string' ? value.sharedFormula : '');
    const result = plainText(value.result);
    text = result ? `${result} (=${formula})` : `=${formula}`;
  } else {
    text = plainText(value);
  }
  text = text.replace(/\r\n?/g, '\n');
  return text.length > MAX_CELL_CHARS ? `${text.slice(0, MAX_CELL_CHARS)}…` : text;
}

function csvField(text: string): string {
  return /[",\n]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

interface SheetRows {
  /** rows with something in them: Excel row number and CSV line */
  rows: { number: number; line: string }[];
  lastColumn: number;
}

/** A sheet's non-empty rows as CSV lines, from column A, without trailing empty cells. */
function sheetRows(sheet: ExcelJS.Worksheet, maxLineChars: number): SheetRows {
  const rows: SheetRows['rows'] = [];
  let lastColumn = 0;
  sheet.eachRow((row, number) => {
    const cells: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell, column) => {
      cells[column - 1] = cellText(cell);
    });
    let end = cells.length;
    while (end > 0 && !cells[end - 1]) end -= 1;
    if (end === 0) return;
    lastColumn = Math.max(lastColumn, end);
    const fields: string[] = [];
    for (let i = 0; i < end; i += 1) fields.push(csvField(cells[i] ?? ''));
    let line = fields.join(',');
    if (line.length > maxLineChars) {
      line = `${line.slice(0, maxLineChars)}… [row cut: ${line.length - maxLineChars} more characters]`;
    }
    rows.push({ number, line });
  });
  return { rows, lastColumn };
}

function stateNote(sheet: ExcelJS.Worksheet): string {
  return sheet.state === 'hidden' || sheet.state === 'veryHidden' ? ' (hidden)' : '';
}

function imagesNote(sheet: ExcelJS.Worksheet): string {
  const count = sheet.getImages().length;
  return count ? `, ${count} image${count === 1 ? '' : 's'} not read` : '';
}

function overviewLine(sheet: ExcelJS.Worksheet, index: number, data: SheetRows): string {
  const first = data.rows[0];
  const last = data.rows[data.rows.length - 1];
  const size =
    first && last
      ? `${data.rows.length} rows × ${data.lastColumn} columns (A${first.number}:${columnLetters(data.lastColumn)}${last.number})`
      : 'empty';
  return `${index}. ${sheet.name}${stateNote(sheet)}: ${size}${imagesNote(sheet)}`;
}

export interface ReadSpreadsheetOptions {
  /** the name shown to the model (path or attachment name) */
  name: string;
  /** a sheet's name or 1-based position; leave out for an overview and every sheet that fits */
  sheet?: string;
  /** first row to show (Excel's row number); with no sheet it applies to the first sheet */
  startRow?: number;
  /** output budget in characters */
  maxChars: number;
}

function findSheet(workbook: ExcelJS.Workbook, wanted: string, name: string): ExcelJS.Worksheet {
  const sheets = workbook.worksheets;
  const trimmed = wanted.trim();
  const byName =
    sheets.find((s) => s.name === trimmed) ??
    sheets.find((s) => s.name.toLowerCase() === trimmed.toLowerCase());
  if (byName) return byName;
  if (/^\d+$/.test(trimmed)) {
    const byIndex = sheets[Number(trimmed) - 1];
    if (byIndex) return byIndex;
  }
  throw new Error(
    `"${name}" has no sheet "${wanted}". Its sheets: ${sheets.map((s, i) => `${i + 1}. ${s.name}`).join(', ')}.`,
  );
}

/**
 * Up to `budget` characters of one sheet from `startRow`, under a `## Sheet:` heading.
 * `next` is the row to continue with, or null when the rest was shown.
 */
function sheetSection(
  sheet: ExcelJS.Worksheet,
  data: SheetRows,
  startRow: number,
  budget: number,
  force: boolean,
): { text: string; next: number | null } | null {
  const rows = data.rows.filter((row) => row.number >= startRow);
  const total = data.rows[data.rows.length - 1]?.number ?? 0;
  const heading = `## Sheet: ${sheet.name}${stateNote(sheet)}`;
  if (rows.length === 0) {
    return {
      text: `${heading}\n${total ? `[no rows from row ${startRow}; last row is ${total}]` : '[empty]'}`,
      next: null,
    };
  }
  const lines: string[] = [];
  let chars = heading.length + 40;
  for (const row of rows) {
    if (chars + row.line.length + 1 > budget && (lines.length > 0 || !force)) break;
    lines.push(row.line);
    chars += row.line.length + 1;
  }
  if (lines.length === 0) return null;
  const firstShown = rows[0]?.number ?? startRow;
  const lastShown = rows[lines.length - 1]?.number ?? firstShown;
  const next = lines.length < rows.length ? (rows[lines.length]?.number ?? null) : null;
  return {
    text: `${heading}\n[rows ${firstShown}-${lastShown} of ${total}]\n${lines.join('\n')}`,
    next,
  };
}

/** A workbook as text for the model: see the module comment. */
export async function readSpreadsheet(
  bytes: Buffer,
  options: ReadSpreadsheetOptions,
): Promise<string> {
  const { name, maxChars } = options;
  const workbook = await loadWorkbook(bytes, name);
  const sheets = workbook.worksheets;
  if (sheets.length === 0) return `"${name}" has no sheets.`;
  const maxLineChars = Math.floor(maxChars / 2);
  const continueHint = (sheet: ExcelJS.Worksheet, row: number) =>
    `Continue with sheet "${sheet.name}", start_row ${row}.`;

  // One sheet, from a row.
  if (options.sheet !== undefined || options.startRow !== undefined) {
    const sheet =
      options.sheet !== undefined ? findSheet(workbook, options.sheet, name) : sheets[0];
    if (!sheet) return `"${name}" has no sheets.`;
    const data = sheetRows(sheet, maxLineChars);
    const position = sheets.indexOf(sheet) + 1;
    const header = `[${name}: sheet ${position} of ${sheets.length}${imagesNote(sheet)}]`;
    const section = sheetSection(
      sheet,
      data,
      Math.max(options.startRow ?? 1, 1),
      maxChars - header.length,
      true,
    );
    if (!section) return header;
    const more = section.next ? `\n[Cut to fit. ${continueHint(sheet, section.next)}]` : '';
    return `${header}\n${section.text}${more}`;
  }

  // Overview, then every sheet that fits.
  const all = sheets.map((sheet) => ({ sheet, data: sheetRows(sheet, maxLineChars) }));
  const overview = [
    `[${name}: ${sheets.length} sheet${sheets.length === 1 ? '' : 's'}. Rows are CSV from column A; formulas show their saved result and (=formula). Charts and pivot tables aren't read.]`,
    ...all.map(({ sheet, data }, i) => overviewLine(sheet, i + 1, data)),
  ].join('\n');
  const parts = [overview];
  let used = overview.length;
  let cutNote = '';
  for (let i = 0; i < all.length; i += 1) {
    const entry = all[i];
    if (!entry) continue;
    const section = sheetSection(entry.sheet, entry.data, 1, maxChars - used - 200, false);
    const rest = all.slice(section ? i + 1 : i).map(({ sheet }) => `"${sheet.name}"`);
    if (!section) {
      cutNote = `[Not shown, to fit: sheets ${rest.join(', ')}. Read one with sheet (name or number).]`;
      break;
    }
    parts.push(section.text);
    used += section.text.length + 2;
    if (section.next) {
      const others = rest.length ? ` Not shown yet: sheets ${rest.join(', ')}.` : '';
      cutNote = `[Cut to fit. ${continueHint(entry.sheet, section.next)}${others}]`;
      break;
    }
  }
  if (cutNote) parts.push(cutNote);
  return parts.join('\n\n');
}

/** Why a sheet name can't be used in Excel, or null when it can. */
export function sheetNameProblem(name: string): string | null {
  if (!name.trim()) return "A sheet name can't be empty.";
  if (name.length > MAX_SHEET_NAME) return `Sheet names are at most ${MAX_SHEET_NAME} characters.`;
  if (BAD_SHEET_NAME.test(name)) return "Sheet names can't contain : \\ / ? * [ or ].";
  if (name.startsWith("'") || name.endsWith("'")) return "Sheet names can't start or end with '.";
  return null;
}
