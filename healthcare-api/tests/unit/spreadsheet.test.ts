import readXlsxFile from "read-excel-file/node";
import { describe, expect, it } from "vitest";
import { readPeriod, fillPoints } from "../../src/modules/reports/report.js";
import { toCsv, toXlsx, type Sheet } from "../../src/lib/spreadsheet.js";

const sheet: Sheet = {
  title: "Orders: December/2026 and a very long name",
  columns: [{ label: "Buyer", type: "text" }, { label: "Units", type: "number" }, { label: "Total", type: "money" }, { label: "GST %", type: "percent" }],
  rows: [["=1+1", 2, 123456, 1800], ["Asha & <Rao>\u0001 “हिन्दी”", 0, -50, 500], [null, null, null, null]],
};

describe("files for spreadsheets", () => {
  it("writes an Excel file with text as text, rupees as numbers and one sheet for each table", async () => {
    const sheets = await readXlsxFile(toXlsx([sheet, sheet]));
    expect(sheets.map(({ sheet: name }) => name)).toEqual(["Orders  December 2026 and a", "Orders  December 2026 and a 2"]);
    expect(sheets[0]!.data.slice(0, 3)).toEqual([["Buyer", "Units", "Total", "GST %"], ["=1+1", 2, 1234.56, 18], ["Asha & <Rao> “हिन्दी”", 0, -0.5, 5]]);
  });

  it("writes CSV that cannot run as a formula, with a title above each of several tables", () => {
    expect(toCsv([sheet])).toBe('Buyer,Units,Total,GST %\r\n\'=1+1,2,1234.56,18\r\nAsha & <Rao>\u0001 “हिन्दी”,0,-0.50,5\r\n,,,');
    expect(toCsv([sheet, sheet]).split("\r\n\r\n")).toHaveLength(2);
  });
});

describe("periods", () => {
  it("counts days in India and fills the days without anything", () => {
    const period = readPeriod({ from: new Date("2026-12-30"), to: new Date("2027-01-01") });
    expect([period.start.toISOString(), period.end.toISOString()]).toEqual(["2026-12-29T18:30:00.000Z", "2027-01-01T18:30:00.000Z"]);
    expect(fillPoints(period, [{ label: "2026-12-31", value: 5 }])).toEqual([{ label: "2026-12-30", value: 0 }, { label: "2026-12-31", value: 5 }, { label: "2027-01-01", value: 0 }]);
  });

  it("shows long periods by month, and refuses more than a year or a turned-around one", () => {
    const long = readPeriod({ from: new Date("2026-04-01"), to: new Date("2027-03-31") });
    expect(fillPoints(long, [])).toHaveLength(12);
    expect(() => readPeriod({ from: new Date("2026-04-01"), to: new Date("2027-04-02") })).toThrow();
    expect(() => readPeriod({ from: new Date("2026-04-02"), to: new Date("2026-04-01") })).toThrow();
  });
});
