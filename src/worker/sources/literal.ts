/**
 * Reads the JavaScript literal that SvelteKit writes into a page. Workers don't allow eval, and shouldn't,
 * so this parses the few forms SvelteKit uses: plain literals, and (function(a,b){…}(1,2)) with repeated values passed by name.
 */
class Ref {
  readonly name: string;
  constructor(name: string) {
    this.name = name;
  }
}
type Any = any; // page data has no fixed shape until buyhatke.ts checks it
// Sticky patterns read a whole run of letters at once. These pages are half a megabyte, and time on a Worker is short
const NAME = /[\w$]*/y,
  WORD = /[\w.+\-$]*/y,
  PLAIN = { '"': /[^"\\]*/y, "'": /[^'\\]*/y } as const;
const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' };

export function readLiteral(s: string, start: number): Any {
  let i = start,
    patches: [Any, string | number, string][] | null = null,
    depth = 0;
  const fail = (m: string): never => {
    throw new Error(`${m} at ${i}`);
  };
  const put = (o: Any, k: string | number, v: Any) => {
    if (v instanceof Ref) patches!.push([o, k, v.name]);
    else o[k] = v;
  };
  const run = (pattern: RegExp): string => {
    pattern.lastIndex = i;
    const found = pattern.exec(s)![0];
    i += found.length;
    return found;
  };
  const ws = () => {
    while (s.charCodeAt(i) <= 32) i++;
  };
  const str = (q: '"' | "'"): string => {
    i++;
    let out = run(PLAIN[q]);
    for (;;) {
      if (i >= s.length) fail('unfinished text');
      if (s[i] === q) {
        i++;
        return out;
      }
      const e = s[i + 1]!; // the only other thing that ends a run is a backslash
      i += 2;
      if (e === 'u') {
        out += String.fromCharCode(parseInt(s.slice(i, i + 4), 16));
        i += 4;
      } else if (e === 'x') {
        out += String.fromCharCode(parseInt(s.slice(i, i + 2), 16));
        i += 2;
      } else if (e !== '\n') out += ESCAPES[e] ?? e;
      out += run(PLAIN[q]);
    }
  };
  const value = (): Any => {
    if (++depth > 200) fail('too deep');
    const v = inner();
    depth--;
    return v;
  };
  const inner = (): Any => {
    ws();
    const c = s[i];
    if (c === '{') {
      const o: Any = {};
      i++;
      for (;;) {
        ws();
        if (s[i] === '}') {
          i++;
          return o;
        }
        let k: string;
        const q = s[i];
        if (q === '"' || q === "'") k = str(q);
        else k = run(NAME);
        ws();
        if (s[i++] !== ':') fail('expected :');
        const v = value();
        if (k !== '__proto__') put(o, k, v);
        ws();
        if (s[i] === ',') i++;
        else if (s[i] !== '}') fail('expected , or }');
      }
    }
    if (c === '[') {
      const a: Any[] = [];
      i++;
      for (;;) {
        ws();
        if (s[i] === ']') {
          i++;
          return a;
        }
        if (s[i] === ',') {
          i++;
          a.push(undefined);
          continue;
        }
        const v = value();
        a.push(undefined);
        put(a, a.length - 1, v);
        ws();
        if (s[i] === ',') i++;
        else if (s[i] !== ']') fail('expected , or ]');
      }
    }
    if (c === '"' || c === "'") return str(c);
    if (s.startsWith('new Date(', i)) {
      i += 9;
      const v = value();
      ws();
      i++;
      return new Date(v);
    }
    if (s.startsWith('(function(', i)) return fn();
    const f = i,
      w = run(WORD);
    if (w === 'true') return true;
    if (w === 'false') return false;
    if (w === 'null') return null;
    if (w === 'undefined' || w === 'NaN') return undefined;
    if (w === 'void') {
      ws();
      value();
      return undefined;
    }
    if (patches && /^[A-Za-z_$][\w$]*$/.test(w)) return new Ref(w);
    const n = Number(w);
    if (w === '' || Number.isNaN(n)) fail(`unexpected ${JSON.stringify(s.slice(f, f + 24))}`);
    return n;
  };
  const fn = (): Any => {
    const outer = patches,
      mine: [Any, string | number, string][] = (patches = []);
    i += 10;
    const e = s.indexOf(')', i),
      names = s.slice(i, e).split(',');
    i = e + 2;
    const sets: [string, string | number, Any][] = [];
    for (;;) {
      ws();
      if (s.startsWith('return', i)) {
        i += 6;
        break;
      }
      const m = /^([A-Za-z_$][\w$]*)(?:\.([\w$]+)|\[(\d+|"(?:[^"\\]|\\.)*")\])=/.exec(s.slice(i, i + 400));
      if (!m) throw new Error(`unknown statement at ${i}`);
      i += m[0].length;
      const v = value();
      sets.push([m[1]!, m[2] ?? (JSON.parse(m[3]!) as string | number), v]);
      ws();
      if (s[i] === ';') i++;
    }
    const box: Any = {};
    put(box, 'v', value());
    ws();
    if (s[i] === ';') i++;
    ws();
    if (s[i++] !== '}') fail('unfinished function');
    if (s[i] === ')') i++;
    if (s[i++] !== '(') fail('no arguments');
    patches = null;
    const env: Any = Object.create(null);
    for (let n = 0; ; n++) {
      ws();
      if (s[i] === ')') {
        i++;
        break;
      }
      if (i >= s.length) fail('unfinished arguments');
      env[names[n]!] = value();
      ws();
      if (s[i] === ',') i++;
    }
    if (s[i] === ')') i++;
    for (const [o, k, n] of mine) o[k] = env[n];
    for (const [n, k, v] of sets) if (k !== '__proto__') env[n][k] = v instanceof Ref ? env[v.name] : v;
    patches = outer;
    return box.v;
  };
  return value();
}

/** Pulls single fields out of a page, so the rest never has to be read. Null when the page carries no data at all. */
export function pageFields(html: string, names: string[]): Record<string, Any> | null {
  const kit = html.indexOf('kit.start'),
    start = kit < 0 ? -1 : html.indexOf('data: [', kit);
  if (start < 0) return null;
  const out: Record<string, Any> = {};
  for (const n of names) {
    let at = -1;
    for (const p of ['{', ',']) {
      const x = html.indexOf(`${p}${n}:`, start);
      if (x >= 0 && (at < 0 || x < at)) at = x;
    }
    if (at < 0) {
      out[n] = undefined;
      continue;
    }
    const f = html.lastIndexOf('(function(', at);
    if (f > start) {
      const v = readLiteral(html, f),
        d = v?.data ?? v;
      if (d && n in d) return Object.fromEntries(names.map((k) => [k, d[k]]));
    }
    out[n] = readLiteral(html, at + n.length + 2);
  }
  return out;
}
