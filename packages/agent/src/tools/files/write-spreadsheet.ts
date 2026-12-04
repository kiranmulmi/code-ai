import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { fileExtension } from '@app/shared';
import { defineTool } from '../define.js';
import { assertCanChange } from '../../guardrails.js';
import { columnLetters, loadWorkbook, sheetNameProblem } from '../../spreadsheet.js';
import { locate } from './walk.js';

type CellInput = string | number | boolean | null;
type Mode = 'replace_sheet' | 'write_cells' | 'append_rows';

interface WriteSpreadsheetInput {
  path: string;
  sheet: string;
  rows?: CellInput[][];
  start_cell?: string;
  mode?: Mode;
  header_bold?: boolean;
  column_widths?: number[];
  rename_sheet?: string;
  delete_sheet?: boolean;
}

const MODES: readonly Mode[] = ['replace_sheet', 'write_cells', 'append_rows'];
/** Excel's own grid limits. */
const MAX_ROWS = 1_048_576;
const MAX_COLUMNS = 16_384;
/** Auto-fit widths stay readable: never narrower or wider than this (in characters). */
const MIN_WIDTH = 6;
const MAX_WIDTH = 60;

function parseCell(ref: string): { row: number; column: number } {
  const match = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/.exec(ref.trim());
  if (!match?.[1] || !match[2]) throw new Error(`start_cell "${ref}" isn't a cell like A1 or C5.`);
  let column = 0;
  for (const letter of match[1].toUpperCase()) column = column * 26 + letter.charCodeAt(0) - 64;
  const row = Number(match[2]);
  if (row < 1 || row > MAX_ROWS || column > MAX_COLUMNS) {
    throw new Error(`start_cell "${ref}" is outside the sheet.`);
  }
  return { row, column };
}

/** A model-supplied cell as an exceljs value: "=..." becomes a formula. */
function toValue(cell: CellInput): ExcelJS.CellValue {
  if (typeof cell === 'string' && cell.startsWith('=') && cell.length > 1) {
    return { formula: cell.slice(1) };
  }
  return cell;
}

function checkRows(rows: unknown): CellInput[][] {
  if (!Array.isArray(rows)) throw new Error('rows must be an array of rows.');
  return rows.map((row, i) => {
    if (!Array.isArray(row)) throw new Error(`rows[${i}] must be an array of cell values.`);
    return row.map((cell: unknown, j) => {
      if (
        cell === null ||
        cell === undefined ||
        typeof cell === 'string' ||
        typeof cell === 'number' ||
        typeof cell === 'boolean'
      ) {
        if (typeof cell === 'number' && !Number.isFinite(cell)) {
          throw new Error(`rows[${i}][${j}] must be a finite number.`);
        }
        return cell ?? null;
      }
      throw new Error(`rows[${i}][${j}] must be a string, number, boolean or null.`);
    });
  });
}

/** Rough auto-fit: the longest value in each written column (formulas count as short). */
function fitColumns(sheet: ExcelJS.Worksheet, rows: CellInput[][], firstColumn: number): void {
  const widths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, i) => {
      const text = cell === null ? '' : String(cell);
      const length = text.startsWith('=') ? 10 : text.length;
      widths[i] = Math.max(widths[i] ?? 0, length);
    });
  }
  widths.forEach((width, i) => {
    const column = sheet.getColumn(firstColumn + i);
    const fitted = Math.min(Math.max(width + 2, MIN_WIDTH), MAX_WIDTH);
    column.width = Math.max(column.width ?? 0, fitted);
  });
}

export const writeSpreadsheet = defineTool<WriteSpreadsheetInput>({
  name: 'write_spreadsheet',
  description:
    "Create or update an Excel workbook (.xlsx) in the workspace folder: write rows to a sheet (replace it, write at a cell, or append), or rename or delete a sheet. Other sheets are kept. Strings starting with '=' become formulas, which Excel calculates when the file is opened. Updating an existing file may drop charts, pivot tables and images it has. For heavy analysis (pivots, merging files, big aggregations) write a small Node script with exceljs and run it with run_command, printing only the result, instead of reading whole sheets (if exceljs isn't found, `npm i exceljs` in a scratch folder first).",
  properties: {
    path: {
      type: 'string',
      description: 'The .xlsx path relative to the workspace folder. Created if missing.',
    },
    sheet: { type: 'string', description: 'The sheet name. Created if missing.' },
    rows: {
      type: 'array',
      description:
        'Rows to write, each an array of cell values (string, number, boolean or null for empty).',
      items: { type: 'array' },
    },
    start_cell: { type: 'string', description: 'Top-left cell to write at. Default A1.' },
    mode: {
      type: 'string',
      enum: MODES,
      description:
        'replace_sheet (default): clear the sheet first. write_cells: overwrite just these cells. append_rows: add after the last used row (start_cell column).',
    },
    header_bold: { type: 'boolean', description: 'Make the first written row bold.' },
    column_widths: {
      type: 'array',
      items: { type: 'number' },
      description:
        'Widths (in characters) of the written columns, from start_cell. Default: fitted roughly.',
    },
    rename_sheet: { type: 'string', description: 'Rename the sheet to this (after writing).' },
    delete_sheet: {
      type: 'boolean',
      description: 'Delete the sheet instead of writing (rows are ignored).',
    },
  },
  optional: [
    'rows',
    'start_cell',
    'mode',
    'header_bold',
    'column_widths',
    'rename_sheet',
    'delete_sheet',
  ],
  needsApproval: true,
  async run(input, ctx) {
    const { root, target, shown } = await locate(ctx, input.path);
    await assertCanChange(root, target);
    if (fileExtension(shown) !== 'xlsx') {
      throw new Error(
        `write_spreadsheet writes .xlsx files only ("${shown}"). Pick a path ending in .xlsx; .xlsm macros would be lost.`,
      );
    }
    const sheetName = input.sheet.trim();
    const nameProblem = sheetNameProblem(sheetName);
    if (nameProblem) throw new Error(nameProblem);

    const existing = await fs.stat(target).catch(() => null);
    if (existing?.isDirectory()) throw new Error(`"${shown}" is a folder.`);
    const workbook = existing
      ? await loadWorkbook(await fs.readFile(target), shown)
      : new ExcelJS.Workbook();
    const findSheet = (name: string) =>
      workbook.worksheets.find((s) => s.name.toLowerCase() === name.toLowerCase());
    let sheet = findSheet(sheetName);

    if (input.delete_sheet) {
      if (!sheet) throw new Error(`"${shown}" has no sheet "${sheetName}".`);
      if (workbook.worksheets.length === 1) {
        throw new Error(`"${sheetName}" is the only sheet; a workbook needs at least one.`);
      }
      workbook.removeWorksheet(sheet.id);
      await save(workbook, target);
      return `Deleted sheet "${sheet.name}" from ${shown} (${workbook.worksheets.length} sheets left).`;
    }

    const rows = checkRows(input.rows ?? []);
    const mode = input.mode ?? 'replace_sheet';
    const rename = input.rename_sheet?.trim();
    if (rename) {
      const problem = sheetNameProblem(rename);
      if (problem) throw new Error(problem);
      const clash = findSheet(rename);
      if (clash && clash !== sheet) throw new Error(`"${shown}" already has a sheet "${rename}".`);
    }
    if (rows.length === 0 && !rename) {
      throw new Error('Give rows to write, rename_sheet or delete_sheet.');
    }

    const created = !sheet;
    if (!sheet) {
      sheet = workbook.addWorksheet(sheetName);
    } else if (mode === 'replace_sheet' && rows.length > 0) {
      // A fresh sheet in the same place: no old values, merges or styles left behind.
      const { id, name, state } = sheet;
      const position = workbook.worksheets.indexOf(sheet);
      workbook.removeWorksheet(id);
      sheet = workbook.addWorksheet(name, { state });
      // Keep its place among the tabs: exceljs orders sheets by orderNo.
      const ordered = workbook.worksheets;
      const moved = ordered.pop();
      if (moved) ordered.splice(position, 0, moved);
      ordered.forEach((s, i) => {
        (s as unknown as { orderNo: number }).orderNo = i + 1;
      });
    }

    let written = '';
    if (rows.length > 0) {
      const start = parseCell(input.start_cell ?? 'A1');
      const left = start.column;
      let top = start.row;
      if (mode === 'append_rows' && !created) top = Math.max(sheet.rowCount + 1, top);
      const width = Math.max(...rows.map((r) => r.length), 1);
      if (top + rows.length - 1 > MAX_ROWS || left + width - 1 > MAX_COLUMNS) {
        throw new Error('The rows would go past the edge of the sheet.');
      }
      rows.forEach((values, i) => {
        const row = sheet.getRow(top + i);
        values.forEach((value, j) => {
          row.getCell(left + j).value = toValue(value);
        });
        if (i === 0 && input.header_bold) {
          for (let j = 0; j < values.length; j += 1) {
            const cell = row.getCell(left + j);
            cell.font = { ...cell.font, bold: true };
          }
        }
        row.commit();
      });
      if (input.column_widths?.length) {
        input.column_widths.forEach((w, i) => {
          if (Number.isFinite(w) && w > 0) sheet.getColumn(left + i).width = Math.min(w, 255);
        });
      } else {
        fitColumns(sheet, rows, left);
      }
      const bottom = top + rows.length - 1;
      const right = left + width - 1;
      written = `${columnLetters(left)}${top}:${columnLetters(right)}${bottom}`;
    }
    if (rename) sheet.name = rename;

    await fs.mkdir(path.dirname(target), { recursive: true });
    await save(workbook, target);

    const what = written ? `Wrote ${rows.length} rows to ${written}` : 'Updated';
    const renamed = rename && rename !== sheetName ? ` (renamed from "${sheetName}")` : '';
    const action = existing ? (created ? 'added sheet' : 'sheet') : 'new file, sheet';
    return `${what} in ${shown}, ${action} "${sheet.name}"${renamed}. The workbook has ${workbook.worksheets.length} sheet${workbook.worksheets.length === 1 ? '' : 's'}: ${workbook.worksheets.map((s) => s.name).join(', ')}.`;
  },
});

/**
 * Write to a temp file next to the target, then rename: a failed write leaves the old file.
 * Formulas aren't calculated here, so Excel is told to recalculate everything on open.
 */
async function save(workbook: ExcelJS.Workbook, target: string): Promise<void> {
  workbook.calcProperties = { ...workbook.calcProperties, fullCalcOnLoad: true };
  const buffer = await workbook.xlsx.writeBuffer();
  const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.writeFile(temp, Buffer.from(buffer));
    await fs.rename(temp, target);
  } catch (error) {
    await fs.rm(temp, { force: true });
    throw error;
  }
}
