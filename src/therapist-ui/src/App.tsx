import { useCallback, useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { PatientForm } from "./components/PatientForm";
import { PhotoUpload } from "./components/PhotoUpload";
import { ProgressView } from "./components/ProgressView";
import { ResultsPage } from "./components/ResultsPage";
import { ReviewScreen } from "./components/ReviewScreen";
import { ShareLink } from "./components/ShareLink";
import { Button } from "./components/ui/button";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { useGenerationProgress } from "./hooks/useGenerationProgress";
import {
  ApiError,
  buildShareUrl,
  createSession,
  getGameJson,
  getShareLink,
  postPhotosFromLibrary,
  startGenerate,
  uploadPhotos,
  uploadVoiceClone,
} from "./api/client";
import type { PatientProfile, StageName } from "./lib/types";

function readResultsRoute(): string | null {
  if (typeof window === "undefined") return null;
  const m = window.location.pathname.match(/^\/results\/([^\/?#]+)/);
  return m ? m[1] : null;
}

interface DoneStats {
  screens: number | null;
  estimatedDurationSeconds: number | null;
  objects: number | null;
}

function summarizeError(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Something went wrong.";
}

const SECONDS_PER_SCREEN = 60; // simple estimate for done-state stats

export function App() {
  const [resultsSid, setResultsSid] = useState<string | null>(() =>
    readResultsRoute(),
  );

  // Allow back/forward nav and direct paste of /results/<sid> URLs.
  useEffect(() => {
    const onPop = () => setResultsSid(readResultsRoute());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  if (resultsSid) {
    return (
      <ResultsPage
        sessionId={resultsSid}
        onBackHome={() => {
          window.history.pushState({}, "", "/");
          setResultsSid(null);
        }}
      />
    );
  }

  return <CreateSessionApp />;
}

function CreateSessionApp() {
  const [stage, setStage] = useState<StageName>("form");
  const [patient, setPatient] = useState<PatientProfile | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  // TASK 26: SHA-256 hashes of library photos the therapist picked.
  const [libraryHashes, setLibraryHashes] = useState<string[]>([]);
  // TASK 28: voice clone reference (optional). Held until /sessions returns,
  // then posted to /voice-clone before /photos. 503 → continue without.
  const [voiceFile, setVoiceFile] = useState<File | null>(null);
  const [voiceWarning, setVoiceWarning] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [doneStats, setDoneStats] = useState<DoneStats>({
    screens: null,
    estimatedDurationSeconds: null,
    objects: null,
  });

  // TASK 23: pipeline-done lands the therapist in the new Review stage.
  // We DON'T fetch the share link or game.json here — that's deferred to
  // handleApproved() so we never display a usable share URL until the
  // therapist has approved the session.
  const onGenerationDone = useCallback(() => {
    if (!sessionId) return;
    setStage("review");
  }, [sessionId]);

  // TASK 23: called by ReviewScreen after a successful POST /approve.
  // Now we can safely fetch the share link + the (now unlocked) game.json
  // for the done-screen stats.
  const handleApproved = useCallback(async () => {
    if (!sessionId) return;
    try {
      const link = await getShareLink(sessionId);
      const url = buildShareUrl(link.patient_url);
      setShareUrl(url);
    } catch (err) {
      const fallback = buildShareUrl(`/play/${sessionId}`);
      setShareUrl(fallback);
      console.warn("share-link failed:", summarizeError(err));
    }
    try {
      const game = await getGameJson(sessionId);
      const screens = Array.isArray(game.screens) ? game.screens.length : null;
      const objectIds = new Set<string>();
      if (Array.isArray(game.screens)) {
        for (const s of game.screens as Array<Record<string, unknown>>) {
          const hotspots = (s as { hotspots?: Array<{ object_id?: string }> })
            .hotspots;
          if (Array.isArray(hotspots)) {
            for (const h of hotspots) {
              if (h?.object_id) objectIds.add(h.object_id);
            }
          }
          const items = (s as { items?: Array<{ object_id?: string }> }).items;
          if (Array.isArray(items)) {
            for (const it of items) {
              if (it?.object_id) objectIds.add(it.object_id);
            }
          }
          const targetId = (s as { target_object_id?: string })
            .target_object_id;
          if (targetId) objectIds.add(targetId);
        }
      }
      setDoneStats({
        screens,
        estimatedDurationSeconds:
          screens != null ? screens * SECONDS_PER_SCREEN : null,
        objects: objectIds.size > 0 ? objectIds.size : null,
      });
    } catch (err) {
      console.warn("game.json fetch failed after approve:", summarizeError(err));
    }
    setStage("done");
  }, [sessionId]);

  const { state: progress, start: startProgress, reset: resetProgress } =
    useGenerationProgress({
      onDone: onGenerationDone,
      onError: () => {
        // Stay on the progress stage; error UI rendered in-place.
      },
    });

  // TASK 23: when the SSE pipeline reports `done`, advance progress→review.
  // The progress→done transition is now driven by approval, not the SSE.
  useEffect(() => {
    if (progress.phase === "done" && stage === "progress") {
      setStage("review");
    }
  }, [progress.phase, stage]);

  function handlePatientSubmit(p: PatientProfile, voice: File | null) {
    setPatient(p);
    setVoiceFile(voice);
    setVoiceWarning(null);
    setStage("upload");
    setUploadError(null);
  }

  async function handleGenerate() {
    // TASK 26: total = new uploads + library selections. Need 3..10.
    if (!patient) return;
    const totalSelected = files.length + libraryHashes.length;
    if (totalSelected < 3 || totalSelected > 10) return;
    setSubmitting(true);
    setUploadError(null);
    try {
      let id = sessionId;
      if (!id) {
        const created = await createSession(patient);
        id = created.session_id;
        setSessionId(id);
      }
      // TASK 28: post voice clone BETWEEN /sessions and /photos. Non-blocking
      // on 503 (ffmpeg missing) — show a warning toast, continue with default.
      if (voiceFile) {
        try {
          await uploadVoiceClone(id, voiceFile);
        } catch (err) {
          const isUnavailable =
            err instanceof ApiError && err.status === 503;
          if (isUnavailable) {
            setVoiceWarning(
              "Voice cloning is unavailable on the server — the session will use the default voice.",
            );
          } else {
            setVoiceWarning(
              `Voice clone upload failed: ${summarizeError(err)}. Continuing with default voice.`,
            );
          }
        }
      }
      // TASK 26: pull library photos in BEFORE uploading new ones so the
      // photos/ dir gets a stable photo_1.jpg .. photo_N.jpg ordering.
      if (libraryHashes.length > 0) {
        try {
          await postPhotosFromLibrary(id, libraryHashes);
        } catch (err) {
          // Library failures are non-fatal — log and continue with new uploads.
          console.warn("photos/library failed:", summarizeError(err));
        }
      }
      if (files.length > 0) {
        await uploadPhotos(id, files);
      }
      await startGenerate(id);
      setStage("progress");
      startProgress(id);
    } catch (err) {
      setUploadError(summarizeError(err));
    } finally {
      setSubmitting(false);
    }
  }

  function handleRetryGeneration() {
    if (!sessionId) return;
    resetProgress();
    setSubmitting(true);
    startGenerate(sessionId)
      .then(() => {
        setStage("progress");
        startProgress(sessionId);
      })
      .catch((err) => {
        setUploadError(summarizeError(err));
        setStage("upload");
      })
      .finally(() => setSubmitting(false));
  }

  function handleStartOver() {
    resetProgress();
    setStage("form");
    setPatient(null);
    setFiles([]);
    setLibraryHashes([]);
    setVoiceFile(null);
    setVoiceWarning(null);
    setSessionId(null);
    setShareUrl(null);
    setUploadError(null);
    setDoneStats({
      screens: null,
      estimatedDurationSeconds: null,
      objects: null,
    });
  }

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: "#FAFAF8" }}
    >
      <header
        className="border-b"
        style={{ borderColor: "#EDEAE3", backgroundColor: "#FAFAF8" }}
      >
        <div className="max-w-[840px] mx-auto w-full px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-base" style={{ color: "#1A1A1A" }}>
              Aphasia Rehab Tool
            </h1>
            <p className="text-xs" style={{ color: "#6B6B6B" }}>
              Therapist console
            </p>
          </div>
          <StageIndicator stage={stage} />
        </div>
      </header>

      <main className="flex-1">
        <div className="max-w-[840px] mx-auto w-full px-6 py-8">
          <div
            key={stage}
            className="rounded-2xl bg-white p-6 sm:p-8 stage-anim"
            style={{ border: "1px solid #E5E5E3" }}
          >
            {stage === "form" && (
              <Section
                title="Patient profile"
                subtitle="Tell us about the patient. This shapes the words and exercises in the game."
              >
                <PatientForm
                  initial={patient ?? undefined}
                  initialVoiceFile={voiceFile}
                  onSubmit={handlePatientSubmit}
                />
              </Section>
            )}

            {stage === "upload" && patient && (
              <Section
                title="Photos from their environment"
                subtitle={`Uploading for ${patient.name}. Choose 3 to 5 photos.`}
                onBack={() => setStage("form")}
              >
                {voiceWarning && (
                  <div
                    className="rounded-md px-4 py-3 text-xs mb-3"
                    style={{
                      background: "#FFF7E8",
                      color: "#7A5A1B",
                      border: "1px solid #F2E0BB",
                    }}
                    role="status"
                  >
                    {voiceWarning}
                  </div>
                )}
                <PhotoUpload
                  files={files}
                  librarySelections={libraryHashes}
                  onChange={setFiles}
                  onLibrarySelectionsChange={setLibraryHashes}
                  onBack={() => setStage("form")}
                  onGenerate={handleGenerate}
                  isSubmitting={submitting}
                  externalError={uploadError}
                />
              </Section>
            )}

            {stage === "progress" && (
              <Section
                title="Building the session"
                subtitle="This usually takes 3–8 minutes. You can leave this tab open."
              >
                <ProgressView
                  steps={progress.steps}
                  elapsedSeconds={progress.elapsedSeconds}
                  latestMessage={progress.latestMessage}
                  errorMessage={progress.errorMessage}
                  detectedPerPhoto={progress.detectedPerPhoto}
                  extractedObjects={progress.extractedObjects}
                  currentVisionPhoto={progress.currentVisionPhoto}
                  ttsCount={progress.ttsCount}
                  ttsTotal={progress.ttsTotal}
                  gameSummary={progress.gameSummary}
                  isDone={progress.phase === "done"}
                />
                {progress.phase === "error" && (
                  <div className="flex justify-end gap-3 pt-5">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleStartOver}
                    >
                      Start over
                    </Button>
                    <Button
                      type="button"
                      onClick={handleRetryGeneration}
                      className="h-10 px-5 rounded-lg"
                      style={{ backgroundColor: "#D4725C", color: "white" }}
                    >
                      Try again
                    </Button>
                  </div>
                )}
              </Section>
            )}

            {stage === "review" && sessionId && (
              <Section
                title="Review the generated game"
                subtitle="Approve the game before sharing the link with the patient."
              >
                <ErrorBoundary>
                  <ReviewScreen
                    sessionId={sessionId}
                    onApproved={handleApproved}
                  />
                </ErrorBoundary>
              </Section>
            )}

            {stage === "done" && shareUrl && (
              <Section
                title="Session ready"
                subtitle={
                  patient
                    ? `Generated for ${patient.name}.`
                    : "Generated successfully."
                }
              >
                <ShareLink
                  shareUrl={shareUrl}
                  stats={doneStats}
                  onStartOver={handleStartOver}
                  sessionId={sessionId}
                />
                {/* QRCodeBox is mounted inside ShareLink (Agent 21). */}
              </Section>
            )}
          </div>

          <p
            className="text-center text-xs mt-6"
            style={{ color: "#9A968F" }}
          >
            Backend: {sessionId ? `session ${sessionId}` : "not started"}
          </p>
        </div>
      </main>
    </div>
  );
}

function Section({
  title,
  subtitle,
  onBack,
  children,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 text-xs hover:underline"
            style={{ color: "#6B6B6B" }}
          >
            <ChevronLeft className="w-3.5 h-3.5" /> Back
          </button>
        )}
        <h2 className="text-xl" style={{ color: "#1A1A1A" }}>
          {title}
        </h2>
        {subtitle && (
          <p className="text-sm" style={{ color: "#6B6B6B" }}>
            {subtitle}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}

const STAGES: Array<{ key: StageName; label: string }> = [
  { key: "form", label: "Profile" },
  { key: "upload", label: "Photos" },
  { key: "progress", label: "Generating" },
  { key: "review", label: "Review" },
  { key: "done", label: "Ready" },
];

function StageIndicator({ stage }: { stage: StageName }) {
  const order: StageName[] = [
    "form",
    "upload",
    "progress",
    "review",
    "done",
  ];
  const idx = order.indexOf(stage);
  return (
    <ol className="hidden sm:flex items-center gap-2 text-xs">
      {STAGES.map((s, i) => {
        const active = i === idx;
        const done = i < idx;
        return (
          <li key={s.key} className="flex items-center gap-2">
            <span
              className="inline-flex items-center justify-center w-6 h-6 rounded-full"
              style={{
                background: active
                  ? "#D4725C"
                  : done
                    ? "#E5F2EA"
                    : "#F1F0EC",
                color: active ? "white" : done ? "#3F8D5C" : "#9A968F",
                fontSize: 11,
              }}
            >
              {i + 1}
            </span>
            <span
              style={{
                color: active ? "#1A1A1A" : "#9A968F",
              }}
            >
              {s.label}
            </span>
            {i < STAGES.length - 1 && (
              <span style={{ color: "#D9D6D0" }}>·</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
