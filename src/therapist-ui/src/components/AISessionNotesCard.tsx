import { useEffect, useState, useCallback } from "react";
import { ClipboardList, RefreshCw } from "lucide-react";
import {
  fetchClinicalNotes,
  type ClinicalNotesResponse,
} from "../api/client";

interface Props {
  sessionId: string;
}

type State =
  | { phase: "loading" }
  | { phase: "ready"; data: ClinicalNotesResponse }
  | { phase: "error"; message: string };

export function AISessionNotesCard({ sessionId }: Props) {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    (refresh = false) => {
      if (refresh) setRefreshing(true);
      else setState({ phase: "loading" });
      fetchClinicalNotes(sessionId, { refresh })
        .then((data) => setState({ phase: "ready", data }))
        .catch((err) => {
          const message =
            err instanceof Error ? err.message : "Could not generate notes";
          setState({ phase: "error", message });
        })
        .finally(() => setRefreshing(false));
    },
    [sessionId],
  );

  useEffect(() => {
    load(false);
  }, [load]);

  return (
    <div
      className="bg-white rounded-xl p-5 space-y-4"
      style={{
        border: "1px solid #E5E5E3",
        borderLeftWidth: 3,
        borderLeftColor: "#3F8D5C",
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className="inline-flex items-center justify-center w-9 h-9 rounded-full"
            style={{ background: "#E5F2EA", color: "#3F8D5C" }}
          >
            <ClipboardList className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-sm" style={{ color: "#1A1A1A" }}>
              Clinical Summary
            </h3>
            <p className="text-xs" style={{ color: "#6B6B6B" }}>
              Structured per-category breakdown with recommendations
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {state.phase === "ready" && (
            <CachedBadge data={state.data} />
          )}
          <button
            type="button"
            onClick={() => load(true)}
            disabled={refreshing || state.phase === "loading"}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:opacity-80 disabled:opacity-50 transition"
            style={{
              border: "1px solid #E5E5E3",
              color: "#3F8D5C",
              background: "#FAFAF8",
            }}
            title="Regenerate notes"
          >
            <RefreshCw
              className={`w-3 h-3 ${refreshing ? "animate-spin" : ""}`}
            />
            {refreshing ? "Refreshing" : "Refresh"}
          </button>
        </div>
      </div>

      {state.phase === "loading" && <Skeleton />}

      {state.phase === "error" && (
        <div className="space-y-2">
          <p className="text-sm" style={{ color: "#B43A2E" }}>
            Could not generate notes — {state.message}
          </p>
          <button
            type="button"
            onClick={() => load(true)}
            className="text-xs hover:underline"
            style={{ color: "#3F8D5C" }}
          >
            Retry
          </button>
        </div>
      )}

      {state.phase === "ready" && (
        <NotesBody text={state.data.notes} />
      )}
    </div>
  );
}

function NotesBody({ text }: { text: string }) {
  // Light markdown rendering: keep paragraphs and turn leading "- " bullets
  // into a real <ul>. Anything else stays as whitespace-pre-wrapped text.
  const blocks = parseBlocks(text);
  return (
    <div className="space-y-3 text-sm leading-relaxed" style={{ color: "#1A1A1A" }}>
      {blocks.map((b, idx) => {
        if (b.kind === "ul") {
          return (
            <ul key={idx} className="space-y-1 pl-5 list-disc">
              {b.items.map((it, i) => (
                <li key={i}>
                  <BulletContent text={it} />
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p
            key={idx}
            className="whitespace-pre-wrap"
            style={{ color: idx === 0 ? "#1A1A1A" : "#1A1A1A" }}
          >
            <ParagraphContent text={b.text} />
          </p>
        );
      })}
    </div>
  );
}

type Block =
  | { kind: "p"; text: string }
  | { kind: "ul"; items: string[] };

function parseBlocks(text: string): Block[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let buf: string[] = [];
  let bullets: string[] = [];

  const flushParagraph = () => {
    if (buf.length) {
      blocks.push({ kind: "p", text: buf.join("\n").trim() });
      buf = [];
    }
  };
  const flushList = () => {
    if (bullets.length) {
      blocks.push({ kind: "ul", items: bullets.slice() });
      bullets = [];
    }
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const isBullet = /^\s*[-•]\s+/.test(line);
    if (isBullet) {
      flushParagraph();
      bullets.push(line.replace(/^\s*[-•]\s+/, ""));
    } else if (line.trim() === "") {
      flushList();
      flushParagraph();
    } else {
      flushList();
      buf.push(line);
    }
  }
  flushList();
  flushParagraph();
  return blocks;
}

function ParagraphContent({ text }: { text: string }) {
  // Bold the leading label "Recommendation:" / "Consider:" if present.
  const m = text.match(/^([A-Z][A-Za-z ]{1,30}):\s*(.*)$/s);
  if (m) {
    return (
      <>
        <strong style={{ color: "#1A1A1A" }}>{m[1]}:</strong> {m[2]}
      </>
    );
  }
  return <>{text}</>;
}

function BulletContent({ text }: { text: string }) {
  // Bold the "Category:" prefix in each bullet for scanability.
  const m = text.match(/^([^:]+):\s*(.*)$/);
  if (m) {
    return (
      <>
        <strong style={{ color: "#1A1A1A" }}>{m[1]}:</strong> {m[2]}
      </>
    );
  }
  return <>{text}</>;
}

function CachedBadge({ data }: { data: ClinicalNotesResponse }) {
  const label = data.cached ? "Cached" : "Just generated";
  const time = formatTimeAgo(data.generated_at);
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px]"
      style={{
        background: "#FAFAF8",
        border: "1px solid #EFEDE8",
        color: "#6B6B6B",
      }}
      title={data.generated_at}
    >
      {label}
      {time ? ` · ${time}` : ""}
    </span>
  );
}

function formatTimeAgo(iso: string): string {
  try {
    const then = new Date(iso).getTime();
    const now = Date.now();
    const diffS = Math.max(0, Math.floor((now - then) / 1000));
    if (diffS < 30) return "just now";
    if (diffS < 60) return `${diffS}s ago`;
    if (diffS < 3600) return `${Math.floor(diffS / 60)}m ago`;
    if (diffS < 86400) return `${Math.floor(diffS / 3600)}h ago`;
    return `${Math.floor(diffS / 86400)}d ago`;
  } catch {
    return "";
  }
}

function Skeleton() {
  return (
    <div className="space-y-2.5">
      <div className="h-3.5 rounded shimmer" style={{ width: "65%" }} />
      <div className="h-3 rounded shimmer" style={{ width: "92%" }} />
      <div className="h-3 rounded shimmer" style={{ width: "88%" }} />
      <div className="h-3 rounded shimmer" style={{ width: "80%" }} />
      <div className="h-3 rounded shimmer mt-2" style={{ width: "70%" }} />
      <style>{`
        .shimmer {
          background: linear-gradient(90deg, #EFEDE8 0%, #F7F5F0 50%, #EFEDE8 100%);
          background-size: 200% 100%;
          animation: shimmerSlide 1.4s ease-in-out infinite;
        }
        @keyframes shimmerSlide {
          0% { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
      `}</style>
    </div>
  );
}
