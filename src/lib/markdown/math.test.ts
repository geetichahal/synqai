import { describe, expect, it } from "vitest";
import { normalizeMath } from "./math";

describe("normalizeMath", () => {
  it("turns \\( \\) into inline dollars", () => {
    expect(normalizeMath("Area is \\( \\pi r^2 \\).")).toBe("Area is $\\pi r^2$.");
  });

  it("turns \\[ \\] into a display block", () => {
    expect(normalizeMath("So:\\[E = mc^2\\]done")).toBe("So:\n$$\nE = mc^2\n$$\ndone");
  });

  it("handles display maths over several lines", () => {
    expect(normalizeMath("\\[\na + b\n= c\n\\]")).toBe("\n$$\na + b\n= c\n$$\n");
  });

  it("makes a one-line $$...$$ on its own line a display equation", () => {
    expect(normalizeMath("Formula:\n$$x = \\frac{1}{2}$$\nDone")).toBe("Formula:\n$$\nx = \\frac{1}{2}\n$$\nDone");
  });

  it("leaves dollar maths inside a sentence alone", () => {
    const text = "Inline $n!$ and block $$\\sum_{i=1}^n i$$ in text";
    expect(normalizeMath(text)).toBe(text);
  });

  it("never touches code blocks or inline code", () => {
    const text = "Regex: `\\(a\\)`\n```python\nre.compile(r'\\(x\\)')\n```\nbut \\(y\\) is maths";
    expect(normalizeMath(text)).toBe("Regex: `\\(a\\)`\n```python\nre.compile(r'\\(x\\)')\n```\nbut $y$ is maths");
  });

  it("is safe while a code block is still streaming in (no closing fence yet)", () => {
    const text = "```latex\n\\(x\\)";
    expect(normalizeMath(text)).toBe(text);
  });
});
