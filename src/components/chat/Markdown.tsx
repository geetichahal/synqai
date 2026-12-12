"use client";
import "katex/dist/katex.min.css";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { normalizeMath } from "@/lib/markdown/math";

const REMARK = [remarkGfm, remarkMath];
// throwOnError false: a half-streamed formula shows as plain text instead of crashing.
const REHYPE: Parameters<typeof ReactMarkdown>[0]["rehypePlugins"] = [[rehypeKatex, { throwOnError: false, strict: false }]];

/** Markdown with maths, as the models write it. */
export function Markdown({ text, streaming }: { text: string; streaming?: boolean }) {
  return (
    <div className={`prose-chat ${streaming ? "caret" : ""}`}>
      <ReactMarkdown remarkPlugins={REMARK} rehypePlugins={REHYPE}>
        {normalizeMath(text)}
      </ReactMarkdown>
    </div>
  );
}
