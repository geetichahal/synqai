"use client";
import "katex/dist/katex.min.css";
import type { Element, ElementContent } from "hast";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { normalizeMath } from "@/lib/markdown/math";
import { CopyButton } from "./CopyButton";

const REMARK = [remarkGfm, remarkMath];
// throwOnError false: a half-streamed formula shows as plain text instead of crashing.
const REHYPE: Parameters<typeof ReactMarkdown>[0]["rehypePlugins"] = [[rehypeKatex, { throwOnError: false, strict: false }]];

/** The plain text inside a HAST node (a code block's source). */
function textOf(node: ElementContent | Element | undefined): string {
  if (!node) return "";
  if (node.type === "text") return node.value;
  if ("children" in node) return node.children.map((c) => textOf(c as ElementContent)).join("");
  return "";
}

const COMPONENTS: Components = {
  // Code blocks: a header with the language and a Copy button.
  pre({ node, children }) {
    const code = node?.children.find((c): c is Element => c.type === "element" && c.tagName === "code");
    const classes = code?.properties?.className;
    const lang = (Array.isArray(classes) ? classes : [])
      .map(String)
      .find((c) => c.startsWith("language-"))
      ?.slice("language-".length);
    const source = textOf(code).replace(/\n$/, "");
    return (
      <div className="code-block">
        <div className="code-head">
          <span>{lang || "code"}</span>
          <CopyButton text={source} label="Copy code" className="!p-1" />
        </div>
        <pre>{children}</pre>
      </div>
    );
  },
  // Wide tables scroll inside a framed box instead of the page.
  table({ children }) {
    return (
      <div className="table-wrap">
        <table>{children}</table>
      </div>
    );
  },
};

/** Markdown with maths, as the models write it. */
export function Markdown({ text, streaming }: { text: string; streaming?: boolean }) {
  return (
    <div className={`prose-chat ${streaming ? "caret" : ""}`}>
      <ReactMarkdown remarkPlugins={REMARK} rehypePlugins={REHYPE} components={COMPONENTS}>
        {normalizeMath(text)}
      </ReactMarkdown>
    </div>
  );
}
