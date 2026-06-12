import { describe, it, expect } from "vitest";
import {
  toNumber,
  parseDelimited,
  rowsToChartData,
  parseCsvToChartData,
} from "../chart-data";

describe("toNumber", () => {
  it("passes through finite numbers", () => {
    expect(toNumber(42)).toBe(42);
    expect(toNumber(0)).toBe(0);
  });

  it("rejects non-finite / non-numeric", () => {
    expect(toNumber(NaN)).toBeNull();
    expect(toNumber(Infinity)).toBeNull();
    expect(toNumber("abc")).toBeNull();
    expect(toNumber("")).toBeNull();
    expect(toNumber(null)).toBeNull();
    expect(toNumber(undefined)).toBeNull();
  });

  it("tolerates spreadsheet formatting (thousands, currency, %)", () => {
    expect(toNumber("1,234")).toBe(1234);
    expect(toNumber("$45")).toBe(45);
    expect(toNumber("12%")).toBe(12);
    expect(toNumber(" 7 ")).toBe(7);
    expect(toNumber("-3.5")).toBe(-3.5);
  });
});

describe("parseDelimited", () => {
  it("parses simple comma CSV", () => {
    expect(parseDelimited("a,b\n1,2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("handles quoted fields with embedded commas and quotes", () => {
    const rows = parseDelimited('name,note\n"Smith, Jr.","He said ""hi"""');
    expect(rows[1]).toEqual(["Smith, Jr.", 'He said "hi"']);
  });

  it("handles CRLF line endings and a missing trailing newline", () => {
    expect(parseDelimited("a,b\r\n1,2\r\n3,4")).toEqual([
      ["a", "b"],
      ["1", "2"],
      ["3", "4"],
    ]);
  });

  it("sniffs tab and semicolon delimiters", () => {
    expect(parseDelimited("a\tb\n1\t2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
    expect(parseDelimited("a;b\n1;2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("rowsToChartData", () => {
  it("skips a non-numeric header row and maps label/value", () => {
    const data = rowsToChartData([
      ["Quarter", "Revenue"],
      ["Q1", 45],
      ["Q2", 62],
    ]);
    expect(data).toEqual([
      { label: "Q1", value: 45 },
      { label: "Q2", value: 62 },
    ]);
  });

  it("treats all-numeric data (no header) as data rows", () => {
    const data = rowsToChartData([
      ["1", "10"],
      ["2", "20"],
    ]);
    expect(data).toEqual([
      { label: "1", value: 10 },
      { label: "2", value: 20 },
    ]);
  });

  it("picks the first numeric column as value, first other as label", () => {
    const data = rowsToChartData([
      ["Region", "Code", "Sales"],
      ["North", "N1", "100"],
      ["South", "S2", "200"],
    ]);
    expect(data).toEqual([
      { label: "North", value: 100 },
      { label: "South", value: 200 },
    ]);
  });

  it("falls back to row index when there is only a value column", () => {
    const data = rowsToChartData([[10], [20], [30]]);
    expect(data).toEqual([
      { label: "1", value: 10 },
      { label: "2", value: 20 },
      { label: "3", value: 30 },
    ]);
  });

  it("drops blank rows and rows with a non-numeric value", () => {
    const data = rowsToChartData([
      ["Label", "Value"],
      ["A", "5"],
      ["", ""],
      ["B", "n/a"],
      ["C", "7"],
    ]);
    expect(data).toEqual([
      { label: "A", value: 5 },
      { label: "C", value: 7 },
    ]);
  });

  it("returns [] when no numeric column exists", () => {
    expect(
      rowsToChartData([
        ["Name", "City"],
        ["A", "London"],
      ]),
    ).toEqual([]);
    expect(rowsToChartData([])).toEqual([]);
  });

  it("caps at 50 points", () => {
    const rows = Array.from({ length: 80 }, (_, i) => [`r${i}`, i]);
    expect(rowsToChartData(rows)).toHaveLength(50);
  });
});

describe("parseCsvToChartData (end-to-end)", () => {
  it("turns a CSV string into chart points", () => {
    const csv = "Month,Signups\nJan,120\nFeb,150\nMar,90";
    expect(parseCsvToChartData(csv)).toEqual([
      { label: "Jan", value: 120 },
      { label: "Feb", value: 150 },
      { label: "Mar", value: 90 },
    ]);
  });

  it("handles currency + thousands formatting from a real export", () => {
    const csv = 'Quarter,Revenue\nQ1,"$1,200"\nQ2,"$2,400"';
    expect(parseCsvToChartData(csv)).toEqual([
      { label: "Q1", value: 1200 },
      { label: "Q2", value: 2400 },
    ]);
  });
});
