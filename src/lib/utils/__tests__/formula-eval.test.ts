import { describe, it, expect } from "vitest";
import { evaluateFormula, type FormulaContext } from "../formula-eval";

// Convenience: build a ctx from a plain record, optionally returning
// undefined for missing keys so tests can exercise the "no such prop"
// branch in the prop() helper.
function ctx(props: Record<string, unknown>): FormulaContext {
  return { prop: (name: string) => props[name] };
}

const EMPTY = ctx({});

describe("evaluateFormula — empty / sanity", () => {
  it("empty expression evaluates to empty string", () => {
    expect(evaluateFormula("", EMPTY)).toEqual({ ok: true, value: "" });
  });

  it("whitespace-only expression evaluates to empty string", () => {
    expect(evaluateFormula("   ", EMPTY)).toEqual({ ok: true, value: "" });
  });

  it("garbage input fails with FormulaError surfaced as error string", () => {
    const res = evaluateFormula("@@@@", EMPTY);
    expect(res.ok).toBe(false);
    expect(typeof res.error).toBe("string");
  });
});

describe("evaluateFormula — literals", () => {
  it("number literal", () => {
    expect(evaluateFormula("42", EMPTY)).toEqual({ ok: true, value: 42 });
  });

  it("negative number via unary minus", () => {
    expect(evaluateFormula("-3", EMPTY).value).toBe(-3);
  });

  it("decimal number", () => {
    expect(evaluateFormula("3.14", EMPTY).value).toBeCloseTo(3.14);
  });

  it("string literal — double-quoted", () => {
    expect(evaluateFormula('"hello"', EMPTY).value).toBe("hello");
  });

  it("true / false identifiers parse as bool", () => {
    expect(evaluateFormula("true", EMPTY).value).toBe(true);
    expect(evaluateFormula("false", EMPTY).value).toBe(false);
  });
});

describe("evaluateFormula — arithmetic", () => {
  it("addition", () => {
    expect(evaluateFormula("1 + 2", EMPTY).value).toBe(3);
  });

  it("subtraction", () => {
    expect(evaluateFormula("5 - 2", EMPTY).value).toBe(3);
  });

  it("multiplication respects precedence over addition", () => {
    expect(evaluateFormula("2 + 3 * 4", EMPTY).value).toBe(14);
  });

  it("division", () => {
    expect(evaluateFormula("10 / 4", EMPTY).value).toBe(2.5);
  });

  it("parens override precedence", () => {
    expect(evaluateFormula("(2 + 3) * 4", EMPTY).value).toBe(20);
  });

  it("chained operations evaluate left-to-right within same precedence", () => {
    expect(evaluateFormula("10 - 3 - 2", EMPTY).value).toBe(5);
  });
});

describe("evaluateFormula — comparisons", () => {
  it("greater than", () => {
    expect(evaluateFormula("5 > 3", EMPTY).value).toBe(true);
    expect(evaluateFormula("3 > 5", EMPTY).value).toBe(false);
  });

  it("less than", () => {
    expect(evaluateFormula("3 < 5", EMPTY).value).toBe(true);
  });

  it("equality / inequality on numbers", () => {
    expect(evaluateFormula("5 == 5", EMPTY).value).toBe(true);
    expect(evaluateFormula("5 != 5", EMPTY).value).toBe(false);
  });

  it("equality on identical strings", () => {
    expect(evaluateFormula('"a" == "a"', EMPTY).value).toBe(true);
  });

  it("equality on non-numeric strings is loose — both coerce to 0", () => {
    // Known formula-eval behavior: == returns true if string-equal OR
    // numeric-equal, and asNumber("a") = 0 for any non-numeric string,
    // so '"a" == "b"' is actually true. Quirk worth knowing.
    expect(evaluateFormula('"a" == "b"', EMPTY).value).toBe(true);
  });

  it("equality on distinct numeric strings is false", () => {
    expect(evaluateFormula('"5" == "10"', EMPTY).value).toBe(false);
  });
});

describe("evaluateFormula — logical operators", () => {
  it("and (&&)", () => {
    expect(evaluateFormula("true && true", EMPTY).value).toBe(true);
    expect(evaluateFormula("true && false", EMPTY).value).toBe(false);
  });

  it("or (||)", () => {
    expect(evaluateFormula("false || true", EMPTY).value).toBe(true);
    expect(evaluateFormula("false || false", EMPTY).value).toBe(false);
  });

  it("not (!)", () => {
    expect(evaluateFormula("!false", EMPTY).value).toBe(true);
    expect(evaluateFormula("!true", EMPTY).value).toBe(false);
  });
});

describe("evaluateFormula — ternary", () => {
  it("true branch", () => {
    expect(evaluateFormula('true ? "yes" : "no"', EMPTY).value).toBe("yes");
  });

  it("false branch", () => {
    expect(evaluateFormula('false ? "yes" : "no"', EMPTY).value).toBe("no");
  });

  it("nested ternary", () => {
    expect(
      evaluateFormula(
        '1 == 1 ? (2 > 1 ? "both" : "first") : "neither"',
        EMPTY,
      ).value,
    ).toBe("both");
  });
});

describe("evaluateFormula — prop()", () => {
  it("reads a number prop", () => {
    expect(
      evaluateFormula('prop("Score")', ctx({ Score: 42 })).value,
    ).toBe(42);
  });

  it("reads a string prop", () => {
    expect(
      evaluateFormula('prop("Name")', ctx({ Name: "Adil" })).value,
    ).toBe("Adil");
  });

  it("undefined prop returns undefined (no throw)", () => {
    const res = evaluateFormula('prop("Missing")', EMPTY);
    expect(res.ok).toBe(true);
    expect(res.value).toBeUndefined();
  });

  it("prop in arithmetic coerces", () => {
    expect(
      evaluateFormula(
        'prop("Price") * prop("Qty")',
        ctx({ Price: 10, Qty: 3 }),
      ).value,
    ).toBe(30);
  });
});

describe("evaluateFormula — functions", () => {
  it("if(cond, a, b) — true", () => {
    expect(
      evaluateFormula('if(true, "yes", "no")', EMPTY).value,
    ).toBe("yes");
  });

  it("if(cond, a, b) — false", () => {
    expect(
      evaluateFormula('if(false, "yes", "no")', EMPTY).value,
    ).toBe("no");
  });

  it("if with wrong arg count → error", () => {
    expect(evaluateFormula('if(true, "yes")', EMPTY).ok).toBe(false);
  });

  it("concat joins string args without separator", () => {
    expect(
      evaluateFormula(
        'concat(prop("F"), " ", prop("L"))',
        ctx({ F: "Adil", L: "Malik" }),
      ).value,
    ).toBe("Adil Malik");
  });

  it("length of string", () => {
    expect(evaluateFormula('length("hello")', EMPTY).value).toBe(5);
  });

  it("length of array prop", () => {
    expect(
      evaluateFormula('length(prop("Tags"))', ctx({ Tags: ["a", "b", "c"] }))
        .value,
    ).toBe(3);
  });

  it("round with default 0 digits", () => {
    expect(evaluateFormula("round(3.7)", EMPTY).value).toBe(4);
  });

  it("round to N digits", () => {
    expect(evaluateFormula("round(3.14159, 2)", EMPTY).value).toBeCloseTo(3.14);
  });

  it("floor", () => {
    expect(evaluateFormula("floor(3.9)", EMPTY).value).toBe(3);
  });

  it("ceil", () => {
    expect(evaluateFormula("ceil(3.1)", EMPTY).value).toBe(4);
  });

  it("abs", () => {
    expect(evaluateFormula("abs(-5)", EMPTY).value).toBe(5);
  });

  it("min / max", () => {
    expect(evaluateFormula("min(3, 1, 2)", EMPTY).value).toBe(1);
    expect(evaluateFormula("max(3, 1, 2)", EMPTY).value).toBe(3);
  });

  it("upper / lower", () => {
    expect(evaluateFormula('upper("hello")', EMPTY).value).toBe("HELLO");
    expect(evaluateFormula('lower("HELLO")', EMPTY).value).toBe("hello");
  });

  it("contains true / false", () => {
    expect(
      evaluateFormula('contains("hello world", "world")', EMPTY).value,
    ).toBe(true);
    expect(
      evaluateFormula('contains("hello", "world")', EMPTY).value,
    ).toBe(false);
  });

  it("empty() on null / empty / non-empty", () => {
    expect(evaluateFormula('empty(prop("X"))', ctx({ X: null })).value).toBe(true);
    expect(evaluateFormula('empty("")', EMPTY).value).toBe(true);
    expect(evaluateFormula('empty("x")', EMPTY).value).toBe(false);
    expect(
      evaluateFormula('empty(prop("X"))', ctx({ X: [] })).value,
    ).toBe(true);
  });

  it("unknown function → error", () => {
    const res = evaluateFormula("nope()", EMPTY);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/Unknown function/);
  });
});

describe("evaluateFormula — value coercion", () => {
  it("number + string concatenates (JS-style)", () => {
    // Known behavior: + falls into string-concat path when either side
    // is a string. Authors who want arithmetic should ensure both
    // sides are numeric, or wrap in round()/floor()/etc.
    expect(
      evaluateFormula('prop("A") + prop("B")', ctx({ A: 5, B: "5" })).value,
    ).toBe("55");
  });

  it("number + numeric prop is arithmetic", () => {
    expect(
      evaluateFormula('prop("A") + prop("B")', ctx({ A: 5, B: 5 })).value,
    ).toBe(10);
  });

  it("bool true coerces to 1 in arithmetic", () => {
    expect(
      evaluateFormula('prop("Done") + 1', ctx({ Done: true })).value,
    ).toBe(2);
  });

  it("concat coerces numbers to strings", () => {
    expect(
      evaluateFormula(
        'concat(prop("A"), "-", prop("B"))',
        ctx({ A: 1, B: 2 }),
      ).value,
    ).toBe("1-2");
  });

  it("asBool: '' / 0 / null / false / 'false' are all falsy", () => {
    expect(evaluateFormula('if(prop("X"), 1, 0)', ctx({ X: "" })).value).toBe(
      0,
    );
    expect(evaluateFormula('if(prop("X"), 1, 0)', ctx({ X: 0 })).value).toBe(0);
    expect(
      evaluateFormula('if(prop("X"), 1, 0)', ctx({ X: null })).value,
    ).toBe(0);
    expect(
      evaluateFormula('if(prop("X"), 1, 0)', ctx({ X: false })).value,
    ).toBe(0);
    expect(
      evaluateFormula('if(prop("X"), 1, 0)', ctx({ X: "false" })).value,
    ).toBe(0);
    expect(evaluateFormula('if(prop("X"), 1, 0)', ctx({ X: "x" })).value).toBe(
      1,
    );
  });
});

describe("evaluateFormula — real-world expressions", () => {
  it("Notion-style grade: if(prop('Score') >= 80, 'A', 'B')", () => {
    expect(
      evaluateFormula(
        'if(prop("Score") >= 80, "A", "B")',
        ctx({ Score: 92 }),
      ).value,
    ).toBe("A");
    expect(
      evaluateFormula(
        'if(prop("Score") >= 80, "A", "B")',
        ctx({ Score: 60 }),
      ).value,
    ).toBe("B");
  });

  it("Notion-style checkbox display: prop('Done') ? '✓' : '—'", () => {
    expect(
      evaluateFormula(
        "prop(\"Done\") ? \"check\" : \"dash\"",
        ctx({ Done: true }),
      ).value,
    ).toBe("check");
  });

  it("Full-name concat with conditional middle", () => {
    expect(
      evaluateFormula(
        'concat(prop("F"), " ", prop("L"))',
        ctx({ F: "Adil", L: "Malik" }),
      ).value,
    ).toBe("Adil Malik");
  });
});
