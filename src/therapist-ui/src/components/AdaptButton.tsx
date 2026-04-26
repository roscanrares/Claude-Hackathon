import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Sparkles,
} from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import {
  buildShareUrl,
  getSessionStatus,
  postAdapt,
} from "../api/client";

interface Props {
  sessionId: string;
}

type Phase = "idle" | "creating" | "running" | "ready" | "error";

const STEP_LABEL: Record<string, string> = {
  vision: "Reusing photos and objects",
  segmentation: "Reusing object index",
  game_gen: "Designing new exercises",
  tts: "Generating speech",
  done: "Done",
};

export function AdaptButton({ sessionId }: Props) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [newSid, setNewSid] = useState<string | null>(null);
  const [stepText, setStepText] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  async function handleClick() {
    setPhase("creating");
    setErrorMsg(null);
    try {
      const resp = await postAdapt(sessionId, { carry_photos: true, async_run: true });
      // Marker so /results/<sessionId> can render <ComparisonView> next time.
      try {
        if (typeof window !== "undefined") {
          window.localStorage.setItem(
            `adaptedFor:${sessionId}`,
            resp.new_session_id,
          );
        }
      } catch {
        // ignore storage quota / SSR
      }
      setNewSid(resp.new_session_id);
      setPhase("running");
      // start polling status
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = setInterval(async () => {
        try {
          const status = await getSessionStatus(resp.new_session_id);
          const step = status.current_step || "";
          setStepText(STEP_LABEL[step] || step || "Working…");
          if (status.state === "ready") {
            if (pollRef.current) clearInterval(pollRef.current);
            setPhase("ready");
          } else if (status.state === "error") {
            if (pollRef.current) clearInterval(pollRef.current);
            setPhase("error");
            setErrorMsg("Backend reported an error generating the new session.");
          }
        } catch (err) {
          console.warn("status poll failed", err);
        }
      }, 1500);
    } catch (err) {
      setPhase("error");
      setErrorMsg(err instanceof Error ? err.message : "Could not start adapt");
    }
  }

  if (phase === "idle") {
    return (
      <div
        className="bg-white rounded-xl p-5 flex flex-col sm:flex-row sm:items-center gap-4 justify-between"
        style={{ border: "1px solid #E5E5E3" }}
      >
        <div>
          <h3 className="text-base" style={{ color: "#1A1A1A" }}>
            Generate the next session
          </h3>
          <p className="text-sm" style={{ color: "#6B6B6B" }}>
            We'll reuse the same photos and bias the new game toward the words
            this patient most needs to practice.
          </p>
        </div>
        <Button
          type="button"
          onClick={handleClick}
          className="h-11 px-5 rounded-lg gap-2 self-start sm:self-auto shrink-0"
          style={{ backgroundColor: "#D4725C", color: "white" }}
        >
          <Sparkles className="w-4 h-4" />
          Generate next session
          <ArrowRight className="w-4 h-4" />
        </Button>
      </div>
    );
  }

  if (phase === "creating" || phase === "running") {
    return (
      <div
        className="bg-white rounded-xl p-5 space-y-3"
        style={{ border: "1px solid #E5E5E3" }}
      >
        <div className="flex items-center gap-3">
          <Loader2 className="w-5 h-5 animate-spin" style={{ color: "#D4725C" }} />
          <div>
            <h3 className="text-base" style={{ color: "#1A1A1A" }}>
              Building the next session
            </h3>
            <p className="text-sm" style={{ color: "#6B6B6B" }}>
              {phase === "creating"
                ? "Preparing…"
                : stepText || "Working…"}
            </p>
          </div>
        </div>
        {newSid && (
          <p className="text-xs font-mono" style={{ color: "#9A968F" }}>
            New session: {newSid.slice(0, 8)}…
          </p>
        )}
      </div>
    );
  }

  if (phase === "ready" && newSid) {
    const playUrl = buildShareUrl(`/play/${newSid}`);
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(playUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        // ignore
      }
    };
    return (
      <div
        className="bg-white rounded-xl p-5 space-y-4"
        style={{
          border: "1px solid #E5E5E3",
          borderLeftWidth: 3,
          borderLeftColor: "#4A9E6B",
        }}
      >
        <div className="flex items-center gap-3">
          <span
            className="inline-flex items-center justify-center w-9 h-9 rounded-full"
            style={{ background: "#E5F2EA", color: "#3F8D5C" }}
          >
            <Sparkles className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-base" style={{ color: "#1A1A1A" }}>
              Next session ready
            </h3>
            <p className="text-sm" style={{ color: "#6B6B6B" }}>
              Share this link with the patient.
            </p>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <Input
            readOnly
            value={playUrl}
            onFocus={(e) => e.currentTarget.select()}
            className="flex-1 h-11 rounded-lg font-mono text-sm"
            style={{ borderColor: "#E0E0E0", backgroundColor: "#F9F9F8" }}
          />
          <Button
            type="button"
            variant="outline"
            onClick={copy}
            className="h-11 px-4 rounded-lg gap-2"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4" /> Copied
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" /> Copy
              </>
            )}
          </Button>
          <Button
            asChild
            className="h-11 px-4 rounded-lg gap-2"
            style={{ backgroundColor: "#D4725C", color: "white" }}
          >
            <a href={playUrl} target="_blank" rel="noreferrer noopener">
              <ExternalLink className="w-4 h-4" /> Open
            </a>
          </Button>
        </div>
        <div className="flex justify-end">
          <a
            href={`/results/${newSid}`}
            className="text-sm hover:underline"
            style={{ color: "#6B6B6B" }}
          >
            View this session's results when done →
          </a>
        </div>
      </div>
    );
  }

  // error
  return (
    <div
      className="bg-white rounded-xl p-5 space-y-2"
      style={{
        border: "1px solid #F2C0B5",
        borderLeftWidth: 3,
        borderLeftColor: "#B43A2E",
      }}
    >
      <h3 className="text-base" style={{ color: "#1A1A1A" }}>
        Could not generate the next session
      </h3>
      <p className="text-sm" style={{ color: "#6B6B6B" }}>
        {errorMsg || "Something went wrong."}
      </p>
      <Button
        type="button"
        variant="outline"
        className="h-9 px-4 rounded-lg"
        onClick={() => {
          setPhase("idle");
          setErrorMsg(null);
        }}
      >
        Try again
      </Button>
    </div>
  );
}
