/**
 * Tiny safe formula evaluator for the `formula` property type.
 * Mirrors a sensible subset of Notion's formula language:
 *
 *   prop("Name")                  → row's Name property value
 *   prop("Price") * prop("Qty")   → arithmetic
 *   prop("Done") ? "✓" : "—"     → ternary
 *   if(prop("Score") >= 80, "A", "B")
 *   concat(prop("First"), " ", prop("Last"))
 *   length(prop("Notes"))
 *   round(prop("Hours"), 1)
 *
 * Explicitly NOT supported (deferred): regex, date math, formatDate,
 * complex array reducers, rollup-of-rollup chaining, currency
 * formatting. Authors writing those expressions get FormulaError with
 * the offending token.
 *
 * Safety: this is a pure recursive-descent parser + tree-walker. No
 * eval / new Function — every operation goes through a typed dispatch
 * so a malicious expression can't escape into the host environment.
 */

// ── Token types ─────────────────────────────────────────────────

type TokenType =
  | "number"
  | "string"
  | "ident"
  | "lparen"
  | "rparen"
  | "comma"
  | "op"
  | "ternary_q"
  | "ternary_c";

interface Token {
  type: TokenType;
  value: string;
  pos: number;
}

class FormulaError extends Error {}

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = src.length;
  const isDigit = (c: string) => c >= "0" && c <= "9";
  const isIdentStart = (c: string) =>
    (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_";
  const isIdentChar = (c: string) => isIdentStart(c) || isDigit(c);

  while (i < len) {
    const c = src[i];
    if (c === " " || c === "\t" || c === "\n" || c === "\r") {
      i++;
      continue;
    }
    const start = i;
    if (c === "(") {
      tokens.push({ type: "lparen", value: c, pos: start });
      i++;
      continue;
    }
    if (c === ")") {
      tokens.push({ type: "rparen", value: c, pos: start });
      i++;
      continue;
    }
    if (c === ",") {
      tokens.push({ type: "comma", value: c, pos: start });
      i++;
      continue;
    }
    if (c === "?") {
      tokens.push({ type: "ternary_q", value: c, pos: start });
      i++;
      continue;
    }
    if (c === ":") {
      tokens.push({ type: "ternary_c", value: c, pos: start });
      i++;
      continue;
    }
    // Strings: double or single quotes; backslash escapes the quote.
    if (c === '"' || c === "'") {
      const quote = c;
      i++;
      let s = "";
      while (i < len && src[i] !== quote) {
        if (src[i] === "\\" && i + 1 < len) {
          s += src[i + 1];
          i += 2;
        } else {
          s += src[i++];
        }
      }
      if (i >= len) {
        throw new FormulaError(`Unterminated string starting at ${start}`);
      }
      i++; // closing quote
      tokens.push({ type: "string", value: s, pos: start });
      continue;
    }
    if (isDigit(c) || (c === "." && i + 1 < len && isDigit(src[i + 1]))) {
      let n = "";
      while (i < len && (isDigit(src[i]) || src[i] === ".")) n += src[i++];
      tokens.push({ type: "number", value: n, pos: start });
      continue;
    }
    if (isIdentStart(c)) {
      let id = "";
      while (i < len && isIdentChar(src[i])) id += src[i++];
      tokens.push({ type: "ident", value: id, pos: start });
      continue;
    }
    // Multi-char operators first
    if (src.startsWith("==", i) || src.startsWith("!=", i)) {
      tokens.push({ type: "op", value: src.slice(i, i + 2), pos: start });
      i += 2;
      continue;
    }
    if (src.startsWith(">=", i) || src.startsWith("<=", i)) {
      tokens.push({ type: "op", value: src.slice(i, i + 2), pos: start });
      i += 2;
      continue;
    }
    if (src.startsWith("&&", i) || src.startsWith("||", i)) {
      tokens.push({ type: "op", value: src.slice(i, i + 2), pos: start });
      i += 2;
      continue;
    }
    if (
      c === "+" ||
      c === "-" ||
      c === "*" ||
      c === "/" ||
      c === "<" ||
      c === ">" ||
      c === "!"
    ) {
      tokens.push({ type: "op", value: c, pos: start });
      i++;
      continue;
    }
    throw new FormulaError(`Unexpected character '${c}' at ${start}`);
  }
  return tokens;
}

// ── AST nodes ───────────────────────────────────────────────────

type Node =
  | { kind: "num"; value: number }
  | { kind: "str"; value: string }
  | { kind: "bool"; value: boolean }
  | { kind: "ident"; name: string }
  | { kind: "call"; name: string; args: Node[] }
  | { kind: "unary"; op: string; arg: Node }
  | { kind: "binary"; op: string; left: Node; right: Node }
  | { kind: "ternary"; cond: Node; then: Node; otherwise: Node };

// ── Parser ──────────────────────────────────────────────────────

class Parser {
  private i = 0;
  constructor(private tokens: Token[]) {}

  private peek(offset = 0): Token | undefined {
    return this.tokens[this.i + offset];
  }
  private eat(): Token {
    return this.tokens[this.i++];
  }
  private expect(type: TokenType, value?: string): Token {
    const t = this.peek();
    if (!t || t.type !== type || (value && t.value !== value)) {
      throw new FormulaError(
        `Expected ${type}${value ? ` '${value}'` : ""} at ${t?.pos ?? "EOF"}`,
      );
    }
    return this.eat();
  }

  parseRoot(): Node {
    const expr = this.parseTernary();
    if (this.i < this.tokens.length) {
      throw new FormulaError(
        `Unexpected trailing token '${this.peek()?.value}' at ${this.peek()?.pos}`,
      );
    }
    return expr;
  }

  private parseTernary(): Node {
    const cond = this.parseOr();
    if (this.peek()?.type === "ternary_q") {
      this.eat();
      const then = this.parseTernary();
      this.expect("ternary_c");
      const otherwise = this.parseTernary();
      return { kind: "ternary", cond, then, otherwise };
    }
    return cond;
  }
  private parseOr(): Node {
    let left = this.parseAnd();
    while (this.peek()?.type === "op" && this.peek()?.value === "||") {
      this.eat();
      const right = this.parseAnd();
      left = { kind: "binary", op: "||", left, right };
    }
    return left;
  }
  private parseAnd(): Node {
    let left = this.parseEquality();
    while (this.peek()?.type === "op" && this.peek()?.value === "&&") {
      this.eat();
      const right = this.parseEquality();
      left = { kind: "binary", op: "&&", left, right };
    }
    return left;
  }
  private parseEquality(): Node {
    let left = this.parseComparison();
    while (
      this.peek()?.type === "op" &&
      (this.peek()!.value === "==" || this.peek()!.value === "!=")
    ) {
      const op = this.eat().value;
      const right = this.parseComparison();
      left = { kind: "binary", op, left, right };
    }
    return left;
  }
  private parseComparison(): Node {
    let left = this.parseAdditive();
    while (
      this.peek()?.type === "op" &&
      ["<", ">", "<=", ">="].includes(this.peek()!.value)
    ) {
      const op = this.eat().value;
      const right = this.parseAdditive();
      left = { kind: "binary", op, left, right };
    }
    return left;
  }
  private parseAdditive(): Node {
    let left = this.parseMultiplicative();
    while (
      this.peek()?.type === "op" &&
      (this.peek()!.value === "+" || this.peek()!.value === "-")
    ) {
      const op = this.eat().value;
      const right = this.parseMultiplicative();
      left = { kind: "binary", op, left, right };
    }
    return left;
  }
  private parseMultiplicative(): Node {
    let left = this.parseUnary();
    while (
      this.peek()?.type === "op" &&
      (this.peek()!.value === "*" || this.peek()!.value === "/")
    ) {
      const op = this.eat().value;
      const right = this.parseUnary();
      left = { kind: "binary", op, left, right };
    }
    return left;
  }
  private parseUnary(): Node {
    if (
      this.peek()?.type === "op" &&
      (this.peek()!.value === "-" || this.peek()!.value === "!")
    ) {
      const op = this.eat().value;
      const arg = this.parseUnary();
      return { kind: "unary", op, arg };
    }
    return this.parsePrimary();
  }
  private parsePrimary(): Node {
    const t = this.peek();
    if (!t) throw new FormulaError("Unexpected EOF");
    if (t.type === "number") {
      this.eat();
      return { kind: "num", value: Number(t.value) };
    }
    if (t.type === "string") {
      this.eat();
      return { kind: "str", value: t.value };
    }
    if (t.type === "lparen") {
      this.eat();
      const inner = this.parseTernary();
      this.expect("rparen");
      return inner;
    }
    if (t.type === "ident") {
      this.eat();
      // Boolean literals
      if (t.value === "true") return { kind: "bool", value: true };
      if (t.value === "false") return { kind: "bool", value: false };
      // Function call
      if (this.peek()?.type === "lparen") {
        this.eat();
        const args: Node[] = [];
        if (this.peek()?.type !== "rparen") {
          args.push(this.parseTernary());
          while (this.peek()?.type === "comma") {
            this.eat();
            args.push(this.parseTernary());
          }
        }
        this.expect("rparen");
        return { kind: "call", name: t.value, args };
      }
      // Bare identifier — uncommon; treat as 0 / "" since we don't expose globals
      return { kind: "ident", name: t.value };
    }
    throw new FormulaError(
      `Unexpected token '${t.value}' (${t.type}) at ${t.pos}`,
    );
  }
}

// ── Evaluator ───────────────────────────────────────────────────

export interface FormulaContext {
  /** Reads a property's value by name for the current row. */
  prop: (name: string) => unknown;
}

function asNumber(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string") {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  if (typeof v === "boolean") return v ? 1 : 0;
  return 0;
}

function asString(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map(asString).join(", ");
  if (typeof v === "object") {
    // Common BlockNote / Notion shape: { text } or { name }
    const obj = v as Record<string, unknown>;
    if (typeof obj.text === "string") return obj.text;
    if (typeof obj.name === "string") return obj.name;
    return JSON.stringify(v);
  }
  return String(v);
}

function asBool(v: unknown): boolean {
  if (v == null || v === false || v === 0 || v === "" || v === "false") {
    return false;
  }
  return true;
}

function evalNode(node: Node, ctx: FormulaContext): unknown {
  switch (node.kind) {
    case "num":
      return node.value;
    case "str":
      return node.value;
    case "bool":
      return node.value;
    case "ident":
      return null;
    case "unary": {
      const v = evalNode(node.arg, ctx);
      if (node.op === "-") return -asNumber(v);
      if (node.op === "!") return !asBool(v);
      throw new FormulaError(`Unknown unary '${node.op}'`);
    }
    case "binary": {
      const L = evalNode(node.left, ctx);
      const R = evalNode(node.right, ctx);
      switch (node.op) {
        case "+":
          // string concat if either side is non-numeric string
          if (typeof L === "string" || typeof R === "string") {
            return asString(L) + asString(R);
          }
          return asNumber(L) + asNumber(R);
        case "-":
          return asNumber(L) - asNumber(R);
        case "*":
          return asNumber(L) * asNumber(R);
        case "/": {
          const r = asNumber(R);
          return r === 0 ? 0 : asNumber(L) / r;
        }
        case "==":
          return asString(L) === asString(R) || asNumber(L) === asNumber(R);
        case "!=":
          return !(asString(L) === asString(R) || asNumber(L) === asNumber(R));
        case "<":
          return asNumber(L) < asNumber(R);
        case ">":
          return asNumber(L) > asNumber(R);
        case "<=":
          return asNumber(L) <= asNumber(R);
        case ">=":
          return asNumber(L) >= asNumber(R);
        case "&&":
          return asBool(L) && asBool(R);
        case "||":
          return asBool(L) ? L : R;
        default:
          throw new FormulaError(`Unknown binary '${node.op}'`);
      }
    }
    case "ternary":
      return asBool(evalNode(node.cond, ctx))
        ? evalNode(node.then, ctx)
        : evalNode(node.otherwise, ctx);
    case "call":
      return callFunction(node.name, node.args, ctx);
  }
}

function callFunction(
  name: string,
  args: Node[],
  ctx: FormulaContext,
): unknown {
  switch (name) {
    case "prop": {
      const nameArg = evalNode(args[0], ctx);
      if (typeof nameArg !== "string") {
        throw new FormulaError(`prop() expects a string name`);
      }
      return ctx.prop(nameArg);
    }
    case "if": {
      if (args.length !== 3) {
        throw new FormulaError("if(cond, a, b) takes exactly 3 args");
      }
      return asBool(evalNode(args[0], ctx))
        ? evalNode(args[1], ctx)
        : evalNode(args[2], ctx);
    }
    case "concat":
      return args.map((a) => asString(evalNode(a, ctx))).join("");
    case "length": {
      const v = evalNode(args[0], ctx);
      if (Array.isArray(v)) return v.length;
      return asString(v).length;
    }
    case "round": {
      const v = asNumber(evalNode(args[0], ctx));
      const digits = args[1] ? asNumber(evalNode(args[1], ctx)) : 0;
      const f = Math.pow(10, digits);
      return Math.round(v * f) / f;
    }
    case "floor":
      return Math.floor(asNumber(evalNode(args[0], ctx)));
    case "ceil":
      return Math.ceil(asNumber(evalNode(args[0], ctx)));
    case "abs":
      return Math.abs(asNumber(evalNode(args[0], ctx)));
    case "min":
      return Math.min(...args.map((a) => asNumber(evalNode(a, ctx))));
    case "max":
      return Math.max(...args.map((a) => asNumber(evalNode(a, ctx))));
    case "upper":
      return asString(evalNode(args[0], ctx)).toUpperCase();
    case "lower":
      return asString(evalNode(args[0], ctx)).toLowerCase();
    case "contains": {
      const haystack = asString(evalNode(args[0], ctx));
      const needle = asString(evalNode(args[1], ctx));
      return haystack.includes(needle);
    }
    case "empty": {
      const v = evalNode(args[0], ctx);
      if (v == null) return true;
      if (typeof v === "string") return v.length === 0;
      if (Array.isArray(v)) return v.length === 0;
      return false;
    }
    default:
      throw new FormulaError(`Unknown function '${name}'`);
  }
}

// ── Public API ──────────────────────────────────────────────────

export interface EvalResult {
  ok: boolean;
  value?: unknown;
  error?: string;
}

/**
 * Parse + evaluate in one shot. Catches FormulaError and any runtime
 * issue (out-of-range arg etc.) so a bad formula doesn't take down
 * the whole row render — it just shows the error text in the cell.
 */
export function evaluateFormula(
  expression: string,
  ctx: FormulaContext,
): EvalResult {
  if (!expression || !expression.trim()) {
    return { ok: true, value: "" };
  }
  try {
    const tokens = tokenize(expression);
    const ast = new Parser(tokens).parseRoot();
    const value = evalNode(ast, ctx);
    return { ok: true, value };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
