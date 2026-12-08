// Tiny CSS parser used by the audit/cleanup tools (no dependencies). Works in the browser and in Node (as an ES module).
// parseCSS(text) → { items } where each item is
//   { kind:'rule', selector, decls:[{prop, value, important, start, end}], ctx:'' | '@media …', start, end }  (start/end = offsets of the whole rule in the text)
//   { kind:'at', text, start, end }                                                                           (keyframes, font-face, property… kept verbatim)
export function parseCSS(text) {
  const items = [];
  const n = text.length;
  const skipComment = i => { if (text[i] === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); return e < 0 ? n : e + 2; } return i; };
  const readBlock = i => { // i at '{'; returns index after the matching '}'
    let depth = 0, q = null;
    for (let j = i; j < n; j++) {
      const c = text[j];
      if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
      if (c === '"' || c === "'") { q = c; continue; }
      if (c === '/' && text[j + 1] === '*') { const e = text.indexOf('*/', j + 2); j = e < 0 ? n : e + 1; continue; }
      if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) return j + 1; }
    }
    return n;
  };
  const splitDecls = (body, base) => { // body between { and }
    const decls = []; let depth = 0, q = null, start = 0;
    const push = (a, b) => {
      const raw = body.slice(a, b);
      const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, '');
      const m = stripped.match(/^\s*([-\w]+)\s*:\s*([\s\S]*?)\s*$/);
      if (!m) return;
      let value = m[2].replace(/;s*$/, ''), important = false;
      const im = value.match(/\s*!\s*important\s*$/i);
      if (im) { important = true; value = value.slice(0, im.index); }
      decls.push({ prop: m[1].toLowerCase(), value, important, start: base + a, end: base + b });
    };
    for (let j = 0; j < body.length; j++) {
      const c = body[j];
      if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
      if (c === '"' || c === "'") { q = c; continue; }
      if (c === '/' && body[j + 1] === '*') { const e = body.indexOf('*/', j + 2); j = e < 0 ? body.length : e + 1; continue; }
      if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (c === ';' && depth === 0) { push(start, j + 1); start = j + 1; }
    }
    if (body.slice(start).trim()) push(start, body.length);
    return decls;
  };
  const parseLevel = (from, to, ctx) => {
    let i = from;
    while (i < to) {
      const c = skipComment(i); if (c !== i) { i = c; continue; }
      if (/\s/.test(text[i])) { i++; continue; }
      // prelude up to '{' or ';'
      let j = i, depth = 0, q = null;
      for (; j < to; j++) {
        const ch = text[j];
        if (q) { if (ch === '\\') j++; else if (ch === q) q = null; continue; }
        if (ch === '"' || ch === "'") { q = ch; continue; }
        if (ch === '/' && text[j + 1] === '*') { const e = text.indexOf('*/', j + 2); j = e < 0 ? to : e + 1; continue; }
        if (ch === '(') depth++; else if (ch === ')') depth--;
        else if ((ch === '{' || ch === ';') && depth === 0) break;
      }
      if (j >= to) break;
      const prelude = text.slice(i, j).replace(/\/\*[\s\S]*?\*\//g, '').trim();
      if (text[j] === ';') { items.push({ kind: 'at', text: text.slice(i, j + 1), start: i, end: j + 1 }); i = j + 1; continue; }
      const end = readBlock(j);
      if (prelude.startsWith('@')) {
        const name = prelude.match(/^@([-\w]+)/)[1].toLowerCase();
        if (name === 'media' || name === 'supports' || name === 'layer') parseLevel(j + 1, end - 1, ctx ? ctx + ' ' + prelude : prelude);
        else items.push({ kind: 'at', text: text.slice(i, end), start: i, end });
      } else {
        items.push({ kind: 'rule', selector: prelude, decls: splitDecls(text.slice(j + 1, end - 1), j + 1), ctx, start: i, end });
      }
      i = end;
    }
  };
  parseLevel(0, n, '');
  return { items };
}

// split a selector list on top-level commas
export function splitSelectors(sel) {
  const out = []; let depth = 0, cur = '', q = null;
  for (let i = 0; i < sel.length; i++) {
    const c = sel[i];
    if (q) { cur += c; if (c === '\\') { cur += sel[++i]; } else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') depth--;
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

// specificity [ids, classes+attrs+pseudo-classes, types+pseudo-elements]
export function specificity(sel) {
  let s = sel.replace(/"[^"]*"|'[^']*'/g, '');
  let a = 0, b = 0, c = 0;
  // :not(), :is(), :has() take the specificity of their most specific argument; :where() is 0
  s = s.replace(/:where\([^)]*\)/g, '');
  s = s.replace(/:(?:not|is|has)\(([^)]*)\)/g, (_, inner) => { let best = [0, 0, 0]; for (const part of splitSelectors(inner)) { const sp = specificity(part); if (sp[0] > best[0] || (sp[0] === best[0] && (sp[1] > best[1] || (sp[1] === best[1] && sp[2] > best[2])))) best = sp; } a += best[0]; b += best[1]; c += best[2]; return ' '; });
  s = s.replace(/#[-\w]+/g, () => { a++; return ' '; });
  s = s.replace(/\[[^\]]*\]/g, () => { b++; return ' '; });
  s = s.replace(/\.[-\w]+/g, () => { b++; return ' '; });
  s = s.replace(/::[-\w]+(\([^)]*\))?/g, () => { c++; return ' '; });
  s = s.replace(/:[-\w]+(\([^)]*\))?/g, () => { b++; return ' '; });
  s = s.replace(/(^|[\s>+~])([a-zA-Z][-\w]*)/g, (m, p) => { c++; return p + ' '; });
  return [a, b, c];
}
