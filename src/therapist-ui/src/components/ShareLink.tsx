import { useState } from "react";
import { BarChart3, Copy, Check, ExternalLink, Sparkles } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { formatElapsed } from "../lib/format";
import { QRCodeBox } from "./QRCodeBox";

interface Stats {
  screens: number | null;
  estimatedDurationSeconds: number | null;
  objects: number | null;
}

interface Props {
  shareUrl: string;
  stats: Stats;
  onStartOver: () => void;
  sessionId?: string | null;
}

export function ShareLink({ shareUrl, stats, onStartOver, sessionId }: Props) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback: select-and-copy via temporary input.
      const ta = document.createElement("textarea");
      ta.value = shareUrl;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } finally {
        document.body.removeChild(ta);
      }
    }
  }

  return (
    <div className="space-y-6 share-anim">
      <div className="flex items-center gap-3">
        <span
          className="inline-flex items-center justify-center w-10 h-10 rounded-full"
          style={{ background: "#E5F2EA", color: "#3F8D5C" }}
        >
          <Sparkles className="w-5 h-5" />
        </span>
        <div>
          <h2 className="text-lg" style={{ color: "#1A1A1A" }}>
            Game ready
          </h2>
          <p className="text-sm" style={{ color: "#6B6B6B" }}>
            Send this link to the patient or their family.
          </p>
        </div>
      </div>

      <div
        className="bg-white rounded-xl p-5 space-y-4"
        style={{
          border: "1px solid #E5E5E3",
          borderLeftWidth: 3,
          borderLeftColor: "#4A9E6B",
        }}
      >
        <div className="grid grid-cols-3 gap-3 text-center">
          <Stat label="Screens" value={stats.screens?.toString() ?? "—"} />
          <Stat
            label="Est. duration"
            value={
              stats.estimatedDurationSeconds != null
                ? formatElapsed(stats.estimatedDurationSeconds)
                : "—"
            }
          />
          <Stat label="Objects" value={stats.objects?.toString() ?? "—"} />
        </div>

        <div className="space-y-2">
          <label
            className="text-xs"
            style={{ color: "#6B6B6B" }}
            htmlFor="share-url"
          >
            Patient link
          </label>
          <div className="flex gap-2">
            <Input
              id="share-url"
              value={shareUrl}
              readOnly
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 h-11 rounded-lg font-mono text-sm"
              style={{ borderColor: "#E0E0E0", backgroundColor: "#F9F9F8" }}
            />
            <Button
              type="button"
              variant="outline"
              onClick={copy}
              className="h-11 px-4 rounded-lg gap-2"
              aria-live="polite"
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
              <a href={shareUrl} target="_blank" rel="noreferrer noopener">
                <ExternalLink className="w-4 h-4" /> Open
              </a>
            </Button>
          </div>
        </div>

        <div className="flex justify-center pt-2">
          <QRCodeBox url={shareUrl} />
        </div>
      </div>

      <div className="flex flex-wrap justify-between items-center gap-2">
        {sessionId ? (
          <Button
            asChild
            variant="outline"
            className="h-10 px-4 rounded-lg gap-2"
          >
            <a href={`/results/${sessionId}`}>
              <BarChart3 className="w-4 h-4" />
              View results when done
            </a>
          </Button>
        ) : (
          <span />
        )}
        <Button
          type="button"
          variant="ghost"
          onClick={onStartOver}
          className="h-10 px-4"
        >
          Start a new session
        </Button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div
      className="rounded-lg py-3"
      style={{ background: "#FAFAF8", border: "1px solid #EFEDE8" }}
    >
      <div className="text-lg" style={{ color: "#1A1A1A" }}>
        {value}
      </div>
      <div className="text-xs" style={{ color: "#6B6B6B" }}>
        {label}
      </div>
    </div>
  );
}
