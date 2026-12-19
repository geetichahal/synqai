/**
 * SynqAI's signature animation: three models on one loop.
 *
 *   idle        the active node breathes, slowly
 *   processing  a pulse travels the loop (a model is answering)
 *   switching   the active ring hops from node to node (handing over)
 *   done        one soft ripple
 *   error       one node turns to warning and the loop goes dashed
 *
 * Pure SVG and CSS: no JavaScript timers, and every motion stops under
 * prefers-reduced-motion (globals.css). Decorative: always aria-hidden, so
 * whatever uses it must say the state in words too.
 */
export type SyncState = "idle" | "processing" | "switching" | "done" | "error";

const NODES = [
  [20, 8],
  [30.39, 26],
  [9.61, 26],
] as const;

const ARCS = ["M24.50 8.87A12 12 0 0 1 31.88 21.67", "M27.39 29.46A12 12 0 0 1 12.61 29.46", "M8.12 21.67A12 12 0 0 1 15.50 8.87"];

export function SyncNodes({ state = "idle", className = "size-6" }: { state?: SyncState; className?: string }) {
  const error = state === "error";
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true" fill="none" data-state={state}>
      {/* The loop: three arcs carrying the conversation between models */}
      <g className="sn-orbit" stroke={error ? "var(--warn)" : "var(--line-strong)"} strokeWidth="2.4" strokeLinecap="round" strokeDasharray={error ? "2 4" : undefined}>
        {ARCS.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>

      {/* processing: a pulse running round the loop */}
      {state === "processing" && (
        <g className="sn-pulse">
          <circle cx="20" cy="20" r="12" stroke="var(--accent-2)" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="12 64" />
        </g>
      )}

      {/* The active-model ring: breathes when idle, hops when switching */}
      {(state === "idle" || state === "switching" || state === "processing") && (
        <g className={state === "switching" ? "sn-hop" : state === "idle" ? "sn-breathe" : undefined}>
          <circle cx={NODES[0][0]} cy={NODES[0][1]} r="6.2" stroke="var(--accent-2)" strokeWidth="1.6" opacity={state === "processing" ? 0.5 : 1} />
        </g>
      )}

      {/* done: a ripple from the centre */}
      {state === "done" && (
        <circle className="sn-ripple" cx="20" cy="20" r="14" stroke="var(--accent-2)" strokeWidth="1.6" />
      )}

      {NODES.map(([x, y], i) => (
        <circle
          key={i}
          className="sn-node"
          cx={x}
          cy={y}
          r="3.6"
          fill={error && i === 1 ? "var(--warn)" : i === 0 || state === "done" ? "var(--accent-2)" : "var(--accent)"}
          opacity={error && i !== 1 ? 0.45 : 1}
        />
      ))}
    </svg>
  );
}
