// The modules a Lua or Teal source requires, read without running tl: a small scanner that walks the text token by
// token, so a `require` inside a comment or a string doesn't count, and that understands every call form Lua allows:
// `require("a.b")`, `require "a.b"`, `require 'a.b'` and `require [[a.b]]`. A computed name (`require(name)`) can't be
// known without running the code and is skipped; declare such a dependency in project.json's `implicitDependencies`.

/** Every module name `text` passes to `require` as a literal string, in order, repeats included. */
export const requiresIn = (text: string): string[] => {
  const out: string[] = [];
  const n = text.length;
  let i = 0;
  // The last significant token: `require` counts only as a plain name, not a field (`x.require`) or method (`x:require`).
  let previous = "";

  /** The level and content start of a long bracket opened at `at` (`[[`, `[==[`), or undefined. */
  const longBracket = (at: number): { level: number; start: number } | undefined => {
    if (text[at] !== "[") return undefined;
    let j = at + 1;
    while (text[j] === "=") j++;
    return text[j] === "[" ? { level: j - at - 1, start: j + 1 } : undefined;
  };
  const closeLong = (from: number, level: number): number => {
    const close = `]${"=".repeat(level)}]`;
    const end = text.indexOf(close, from);
    return end === -1 ? n : end + close.length;
  };
  /** A string literal at `at`: its value and where it ends, or undefined. */
  const stringAt = (at: number): { value: string; end: number } | undefined => {
    const c = text[at];
    if (c === '"' || c === "'") {
      let j = at + 1;
      let value = "";
      while (j < n && text[j] !== c && text[j] !== "\n") {
        if (text[j] === "\\") {
          value += text[j + 1] ?? "";
          j += 2;
        } else value += text[j++];
      }
      return { value, end: j + 1 };
    }
    const long = longBracket(at);
    if (long) {
      const end = closeLong(long.start, long.level);
      const close = long.level + 2;
      return { value: text.slice(long.start, Math.max(long.start, end - close)).replace(/^\n/, ""), end };
    }
    return undefined;
  };
  const skipSpace = (at: number): number => {
    let j = at;
    for (;;) {
      while (j < n && /\s/.test(text[j] ?? "")) j++;
      if (text.startsWith("--", j)) {
        const long = longBracket(j + 2);
        if (long) j = closeLong(long.start, long.level);
        else {
          const eol = text.indexOf("\n", j);
          j = eol === -1 ? n : eol + 1;
        }
        continue;
      }
      return j;
    }
  };

  while (i < n) {
    i = skipSpace(i);
    if (i >= n) break;
    const c = text[i] ?? "";
    const literal = stringAt(i);
    if (literal) {
      i = literal.end;
      previous = "string";
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < n && /\w/.test(text[j] ?? "")) j++;
      const word = text.slice(i, j);
      if (word === "require" && previous !== "." && previous !== ":") {
        let k = skipSpace(j);
        const call = text[k] === "(";
        if (call) k = skipSpace(k + 1);
        const arg = stringAt(k);
        if (arg && /^[\w.-]+$/.test(arg.value)) {
          const after = call ? skipSpace(arg.end) : arg.end;
          if (!call || text[after] === ")") out.push(arg.value);
        }
      }
      previous = word;
      i = j;
      continue;
    }
    previous = c;
    i++;
  }
  return out;
};
