/**
 * Models write maths in different styles: $x$, $$x$$, \(x\) and \[x\].
 * The Markdown math plugin understands only the dollar forms, so this
 * converts the backslash forms first.
 *
 * Code is left untouched: in ```blocks``` and `inline code`, a "\(" is
 * code (a regex, a LaTeX lesson...), not maths to render.
 */

// Fenced blocks first, then inline code spans.
const CODE = /(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`[^`\n]*`)/g;

export function normalizeMath(text: string): string {
  return text
    .split(CODE)
    .map((part, i) => {
      if (i % 2 === 1) return part; // a code part
      return part
        .replace(/\\\[([\s\S]+?)\\\]/g, (_, body: string) => `\n$$\n${body.trim()}\n$$\n`)
        .replace(/\\\(([\s\S]+?)\\\)/g, (_, body: string) => `$${body.trim()}$`)
        // "$$x$$" alone on a line is meant as a display equation; the plugin
        // only shows it as one when the $$ are on their own lines.
        .replace(/^[ \t]*\$\$([^\n]+?)\$\$[ \t]*$/gm, (_, body: string) => `$$\n${body.trim()}\n$$`);
    })
    .join("");
}
