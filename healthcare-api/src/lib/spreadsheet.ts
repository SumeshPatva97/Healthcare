import { strToU8, zipSync } from "fflate";

/** Money is given in paise and shown in rupees. */
export type ColumnType = "text" | "number" | "money" | "percent";
export type Cell = string | number | null;
export type Sheet = { title: string; columns: { label: string; type: ColumnType }[]; rows: Cell[][] };
export type FileFormat = "csv" | "xlsx";

/** Text for one CSV cell. A leading sign would make a spreadsheet run the text as a formula, unless it is just a negative number. */
export function csvCell(value: string | number): string {
  const text = typeof value === "string" && /^[=+\-@\t\r]/.test(value) && !/^-\d+(\.\d+)?$/.test(value) ? `'${value}` : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Percentages are saved in hundredths, as tax rates are. */
const plain = (value: Cell, type: ColumnType): string | number =>
  value === null ? "" : typeof value === "string" || type === "text" || type === "number" ? value : type === "money" ? (value / 100).toFixed(2) : value / 100;

/** Several tables follow each other, each under its title. */
export function toCsv(sheets: Sheet[]): string {
  const table = ({ title, columns, rows }: Sheet) =>
    [...(sheets.length > 1 ? [[title]] : []), columns.map(({ label }) => label), ...rows.map((row) => row.map((cell, index) => plain(cell, columns[index]!.type)))]
      .map((cells) => cells.map(csvCell).join(","))
      .join("\r\n");
  return sheets.map(table).join("\r\n\r\n");
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const RELATIONS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
// Excel refuses a file that holds control characters.
const allowed = (sign: string) => sign >= " " ? sign !== "\ufffe" && sign !== "\uffff" : "\t\n\r".includes(sign);
const escape = (text: string) => [...text].filter(allowed).join("").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const textCell = (text: string, style = 0) => `<c t="inlineStr" s="${style}"><is><t xml:space="preserve">${escape(text)}</t></is></c>`;

function sheetXml({ columns, rows }: Sheet): string {
  const cell = (value: Cell, type: ColumnType) => {
    if (value === null || value === "") return "<c/>";
    if (typeof value === "string") return textCell(value);
    return type === "money" || type === "percent" ? `<c s="2"><v>${value / 100}</v></c>` : `<c><v>${value}</v></c>`;
  };
  const body = [`<row>${columns.map(({ label }) => textCell(label, 1)).join("")}</row>`, ...rows.map((row) => `<row>${row.map((value, index) => cell(value, columns[index]!.type)).join("")}</row>`)];
  const widths = columns.map(({ type }, index) => `<col min="${index + 1}" max="${index + 1}" width="${type === "text" ? 26 : 14}" customWidth="1"/>`).join("");
  // The heading row stays in view.
  return `${XML}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths}</cols><sheetData>${body.join("")}</sheetData></worksheet>`;
}

/** Excel allows 31 characters in a sheet name, no special signs, and every name once. */
function sheetNames(sheets: Sheet[]): string[] {
  const names: string[] = [];
  for (const { title } of sheets) {
    const base = title.replaceAll(/[\\/?*[\]:']/g, " ").slice(0, 28).trim() || "Sheet";
    let name = base;
    for (let count = 2; names.some((used) => used.toLowerCase() === name.toLowerCase()); count++) name = `${base} ${count}`;
    names.push(name);
  }
  return names;
}

/** An Excel workbook with one sheet for each table. Text is always saved as text, so it cannot run as a formula. */
export function toXlsx(sheets: Sheet[]): Buffer {
  const names = sheetNames(sheets);
  const type = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const files: Record<string, string> = {
    "[Content_Types].xml": `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/>${sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="${type}.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${RELATIONS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${XML}<workbook xmlns="${MAIN}" xmlns:r="${RELATIONS}"><sheets>${names.map((name, index) => `<sheet name="${escape(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${XML}<Relationships xmlns="${PACKAGE}/relationships">${sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="${RELATIONS}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${RELATIONS}/styles" Target="styles.xml"/></Relationships>`,
    // Styles: 0 plain, 1 bold for headings, 2 a number with two decimals.
    "xl/styles.xml": `${XML}<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="4" applyNumberFormat="1"/></cellXfs></styleSheet>`,
    ...Object.fromEntries(sheets.map((sheet, index) => [`xl/worksheets/sheet${index + 1}.xml`, sheetXml(sheet)])),
  };
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([path, content]) => [path, strToU8(content)]))));
}
