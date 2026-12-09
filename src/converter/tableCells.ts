/**
 * GFM table-cell helpers.
 *
 * A "|" separates cells only when it is not escaped (`\|`) and not inside
 * an inline code span. markdown-it's splitter honors `\|` but still splits
 * on a pipe inside inline code, so the HTML path escapes those pipes before
 * render. The DOCX path splits with these rules directly.
 */

function codeSpanEnd(line: string, contentStart: number, ticks: number): number {
  let i = contentStart;
  while (i < line.length) {
    if (line[i] !== '`') {
      i++;
      continue;
    }
    let run = 0;
    while (i + run < line.length && line[i + run] === '`') {
      run++;
    }
    if (run === ticks) {
      return i;
    }
    i += run;
  }
  return -1;
}

/** Escape `|` that sits inside an inline code span so a later splitter keeps the cell intact. */
export function escapePipesInsideCodeSpans(line: string): string {
  let out = '';
  let i = 0;
  while (i < line.length) {
    if (line[i] === '\\' && i + 1 < line.length) {
      out += line[i] + line[i + 1];
      i += 2;
      continue;
    }
    if (line[i] === '`') {
      let ticks = 0;
      while (i + ticks < line.length && line[i + ticks] === '`') {
        ticks++;
      }
      const end = codeSpanEnd(line, i + ticks, ticks);
      if (end === -1) {
        out += line[i];
        i++;
        continue;
      }
      const content = line.slice(i + ticks, end).replace(/(?<!\\)\|/g, '\\|');
      out += line.slice(i, i + ticks) + content + line.slice(end, end + ticks);
      i = end + ticks;
      continue;
    }
    out += line[i];
    i++;
  }
  return out;
}

/**
 * Split one GFM table row into cell strings.
 * `\|` outside code becomes a literal "|". Pipes inside inline code stay in that cell.
 */
export function splitMarkdownTableRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) {
    s = s.slice(1);
  }
  if (s.endsWith('|') && !s.endsWith('\\|')) {
    s = s.slice(0, -1);
  }

  const cells: string[] = [];
  let current = '';
  let i = 0;
  while (i < s.length) {
    if (s[i] === '\\' && i + 1 < s.length) {
      current += s[i + 1] === '|' ? '|' : s[i] + s[i + 1];
      i += 2;
      continue;
    }
    if (s[i] === '`') {
      let ticks = 0;
      while (i + ticks < s.length && s[i + ticks] === '`') {
        ticks++;
      }
      const end = codeSpanEnd(s, i + ticks, ticks);
      if (end !== -1) {
        current += s.slice(i, end + ticks);
        i = end + ticks;
        continue;
      }
    }
    if (s[i] === '|') {
      cells.push(current.trim());
      current = '';
      i++;
      continue;
    }
    current += s[i];
    i++;
  }
  cells.push(current.trim());
  return cells;
}
