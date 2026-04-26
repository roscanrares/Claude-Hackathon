import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Image as ImageIcon, Library, X } from "lucide-react";
import { Button } from "./ui/button";
import { formatBytes } from "../lib/format";
import {
  fetchPhotoLibrary,
  resolveAssetUrl,
} from "../api/client";
import type { PhotoLibraryEntry } from "../lib/types";

const MIN_PHOTOS = 3;
const MAX_PHOTOS = 10;
const MAX_BYTES = 15 * 1024 * 1024; // 15 MB
const ACCEPT_MIME = ["image/jpeg", "image/png", "image/jpg"];

interface Props {
  files: File[];
  /** Selected library photo SHA-256 hashes (TASK 26). */
  librarySelections?: string[];
  onChange: (files: File[]) => void;
  /** Called when the therapist toggles library cards (TASK 26). */
  onLibrarySelectionsChange?: (hashes: string[]) => void;
  onBack: () => void;
  onGenerate: () => void;
  isSubmitting: boolean;
  externalError?: string | null;
}

interface Item {
  file: File;
  url: string;
}

function fileKey(f: File): string {
  return `${f.name}__${f.size}__${f.lastModified}`;
}

export function PhotoUpload({
  files,
  librarySelections = [],
  onChange,
  onLibrarySelectionsChange,
  onBack,
  onGenerate,
  isSubmitting,
  externalError,
}: Props) {
  const [items, setItems] = useState<Item[]>(() =>
    files.map((f) => ({ file: f, url: URL.createObjectURL(f) })),
  );
  const [dragOver, setDragOver] = useState(false);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  // ── TASK 26 photo library state ─────────────────────────────────────────
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryEntries, setLibraryEntries] = useState<PhotoLibraryEntry[]>(
    [],
  );
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [selectedHashes, setSelectedHashes] = useState<Set<string>>(
    () => new Set(librarySelections),
  );

  // Sync upward when items change.
  useEffect(() => {
    onChange(items.map((i) => i.file));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  // Sync upward when library selections change.
  useEffect(() => {
    onLibrarySelectionsChange?.(Array.from(selectedHashes));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedHashes]);

  // Load library on first expand.
  useEffect(() => {
    if (!libraryOpen || libraryEntries.length > 0 || libraryLoading) return;
    setLibraryLoading(true);
    setLibraryError(null);
    fetchPhotoLibrary()
      .then((rows) => setLibraryEntries(rows))
      .catch((err: unknown) =>
        setLibraryError(err instanceof Error ? err.message : "Could not load library"),
      )
      .finally(() => setLibraryLoading(false));
  }, [libraryOpen, libraryEntries.length, libraryLoading]);

  // Cleanup object URLs on unmount.
  useEffect(() => {
    return () => {
      items.forEach((i) => URL.revokeObjectURL(i.url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totalSelected = items.length + selectedHashes.size;

  const addFiles = useCallback(
    (incoming: FileList | File[]) => {
      const arr = Array.from(incoming);
      const errs: string[] = [];
      const accepted: Item[] = [];
      const existingKeys = new Set(items.map((i) => fileKey(i.file)));

      for (const f of arr) {
        if (!ACCEPT_MIME.includes(f.type)) {
          errs.push(`${f.name}: must be JPG or PNG.`);
          continue;
        }
        if (f.size > MAX_BYTES) {
          errs.push(`${f.name}: exceeds 15 MB (${formatBytes(f.size)}).`);
          continue;
        }
        if (existingKeys.has(fileKey(f))) continue;
        accepted.push({ file: f, url: URL.createObjectURL(f) });
        existingKeys.add(fileKey(f));
      }

      const remainingSlots = Math.max(
        0,
        MAX_PHOTOS - items.length - selectedHashes.size,
      );
      let next = [...items, ...accepted.slice(0, remainingSlots)];
      if (accepted.length > remainingSlots) {
        const overflow = accepted.length - remainingSlots;
        for (const item of accepted.slice(remainingSlots)) {
          URL.revokeObjectURL(item.url);
        }
        errs.push(
          `Only ${MAX_PHOTOS} photos allowed total; dropped ${overflow} extra.`,
        );
      }
      if (next.length > MAX_PHOTOS) {
        for (const item of next.slice(MAX_PHOTOS)) URL.revokeObjectURL(item.url);
        next = next.slice(0, MAX_PHOTOS);
      }
      setValidationErrors(errs);
      setItems(next);
    },
    [items, selectedHashes.size],
  );

  const remove = useCallback((idx: number) => {
    setItems((prev) => {
      const item = prev[idx];
      if (item) URL.revokeObjectURL(item.url);
      return prev.filter((_, i) => i !== idx);
    });
  }, []);

  const toggleLibraryHash = useCallback(
    (sha: string) => {
      setSelectedHashes((prev) => {
        const next = new Set(prev);
        if (next.has(sha)) {
          next.delete(sha);
        } else {
          if (items.length + next.size >= MAX_PHOTOS) {
            setValidationErrors([
              `Only ${MAX_PHOTOS} photos allowed total — uncheck others first.`,
            ]);
            return prev;
          }
          next.add(sha);
        }
        return next;
      });
    },
    [items.length],
  );

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(true);
  }, []);
  const onDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
  }, []);
  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragOver(false);
      if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
    },
    [addFiles],
  );

  const onInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files?.length) addFiles(e.target.files);
      e.target.value = "";
    },
    [addFiles],
  );

  const isValidCount = useMemo(
    () => totalSelected >= MIN_PHOTOS && totalSelected <= MAX_PHOTOS,
    [totalSelected],
  );

  const cacheReuseLine = useMemo(() => {
    if (selectedHashes.size === 0) return null;
    return `${selectedHashes.size} of ${totalSelected} already processed — reusing cache (saves ~${
      selectedHashes.size * 80
    }s)`;
  }, [selectedHashes.size, totalSelected]);

  return (
    <div className="space-y-5">
      <div
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        className="rounded-xl border-2 border-dashed flex flex-col items-center justify-center text-center px-6 py-10 cursor-pointer transition-colors"
        style={{
          borderColor: dragOver ? "#D4725C" : "#E0E0E0",
          backgroundColor: dragOver ? "#FBF1ED" : "transparent",
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
      >
        <ImageIcon className="w-7 h-7 mb-3" style={{ color: "#6B6B6B" }} />
        <p className="text-sm" style={{ color: "#1A1A1A" }}>
          Drag photos here or click to browse
        </p>
        <p
          className="text-xs mt-2 max-w-md"
          style={{ color: "#6B6B6B", lineHeight: 1.5 }}
        >
          Upload 3 to 10 photos from the patient's home, workplace, or daily environment.
        </p>
        <p className="text-xs mt-2" style={{ color: "#6B6B6B" }}>
          {MIN_PHOTOS}–{MAX_PHOTOS} photos · JPG or PNG · max 15 MB each
        </p>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/jpg"
          multiple
          className="hidden"
          onChange={onInputChange}
        />
      </div>

      {/* TASK 26 — Photo library expander */}
      <div className="rounded-xl border" style={{ borderColor: "#E5E5E3" }}>
        <button
          type="button"
          onClick={() => setLibraryOpen((v) => !v)}
          className="w-full flex items-center justify-between px-4 py-3 text-left"
          aria-expanded={libraryOpen}
        >
          <span className="flex items-center gap-2 text-sm" style={{ color: "#1A1A1A" }}>
            <Library className="w-4 h-4" style={{ color: "#6B6B6B" }} />
            Or pick from library
            {selectedHashes.size > 0 && (
              <span
                className="text-xs px-2 py-0.5 rounded-full"
                style={{ background: "#E5F2EA", color: "#3F8D5C" }}
              >
                {selectedHashes.size} selected
              </span>
            )}
          </span>
          {libraryOpen ? (
            <ChevronUp className="w-4 h-4" style={{ color: "#6B6B6B" }} />
          ) : (
            <ChevronDown className="w-4 h-4" style={{ color: "#6B6B6B" }} />
          )}
        </button>
        {libraryOpen && (
          <div className="px-4 pb-4 pt-1 border-t" style={{ borderColor: "#EFEDE8" }}>
            {libraryLoading && (
              <p className="text-xs" style={{ color: "#6B6B6B" }}>
                Loading past photos…
              </p>
            )}
            {libraryError && (
              <p className="text-xs" style={{ color: "#A8362F" }}>
                Could not load library: {libraryError}
              </p>
            )}
            {!libraryLoading &&
              !libraryError &&
              libraryEntries.length === 0 && (
                <p className="text-xs" style={{ color: "#9A968F" }}>
                  No past photos yet. Once a session finishes processing,
                  its photos appear here for reuse.
                </p>
              )}
            {libraryEntries.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-3 mt-3">
                {libraryEntries.map((entry) => {
                  const checked = selectedHashes.has(entry.sha256);
                  return (
                    <button
                      key={entry.sha256}
                      type="button"
                      onClick={() => toggleLibraryHash(entry.sha256)}
                      className="relative aspect-square rounded-lg overflow-hidden text-left"
                      style={{
                        border: checked
                          ? "2px solid #3F8D5C"
                          : "1px solid #E5E5E3",
                        boxShadow: checked
                          ? "0 0 0 2px rgba(63,141,92,0.18)"
                          : undefined,
                      }}
                      title={entry.original_filename}
                    >
                      <img
                        src={resolveAssetUrl(entry.thumb_url)}
                        alt={entry.original_filename}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                      <span
                        className="absolute bottom-1 left-1 text-[10px] px-1.5 py-0.5 rounded"
                        style={{
                          background: "rgba(0,0,0,0.55)",
                          color: "white",
                        }}
                      >
                        {entry.object_count} objects
                      </span>
                      <span
                        className="absolute top-1 right-1 w-5 h-5 rounded-full flex items-center justify-center text-[10px]"
                        style={{
                          background: checked ? "#3F8D5C" : "rgba(255,255,255,0.85)",
                          color: checked ? "white" : "#6B6B6B",
                          border: checked ? "none" : "1px solid #E5E5E3",
                        }}
                      >
                        {checked ? "✓" : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {cacheReuseLine && (
        <p
          className="text-xs px-3 py-2 rounded"
          style={{ background: "#E5F2EA", color: "#235A39" }}
        >
          {cacheReuseLine}
        </p>
      )}

      {items.length > 0 && (
        <div>
          <div className="flex items-baseline justify-between mb-3">
            <h3 className="text-sm" style={{ color: "#1A1A1A" }}>
              Selected photos
            </h3>
            <span className="text-xs" style={{ color: "#6B6B6B" }}>
              {totalSelected} of {MAX_PHOTOS}
            </span>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
            {items.map((item, idx) => (
              <div
                key={item.url}
                className="relative aspect-square rounded-lg overflow-hidden bg-muted group"
                style={{ border: "1px solid #E5E5E3" }}
              >
                <img
                  src={item.url}
                  alt={item.file.name}
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    remove(idx);
                  }}
                  aria-label={`Remove ${item.file.name}`}
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
                <div
                  className="absolute bottom-0 inset-x-0 px-2 py-1 text-[10px] truncate"
                  style={{ background: "rgba(0,0,0,0.5)", color: "white" }}
                  title={item.file.name}
                >
                  {item.file.name}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {(validationErrors.length > 0 || externalError) && (
        <div
          className="rounded-md px-4 py-3 text-sm"
          style={{
            background: "#FCEDEA",
            color: "#7A2A1B",
            border: "1px solid #F2C8BF",
          }}
          role="alert"
        >
          {externalError && <p>{externalError}</p>}
          {validationErrors.map((er, i) => (
            <p key={i}>{er}</p>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={onBack}
          disabled={isSubmitting}
          className="h-11 px-5 rounded-lg"
        >
          Back
        </Button>
        <div className="flex items-center gap-3">
          {!isValidCount && totalSelected > 0 && (
            <span className="text-xs" style={{ color: "#6B6B6B" }}>
              Need at least {MIN_PHOTOS} photos
            </span>
          )}
          <Button
            type="button"
            onClick={onGenerate}
            disabled={!isValidCount || isSubmitting}
            className="h-11 px-6 rounded-lg"
            style={{
              backgroundColor: !isValidCount || isSubmitting ? undefined : "#D4725C",
              color: !isValidCount || isSubmitting ? undefined : "white",
            }}
          >
            {isSubmitting ? "Starting…" : "Generate session"}
          </Button>
        </div>
      </div>
    </div>
  );
}
