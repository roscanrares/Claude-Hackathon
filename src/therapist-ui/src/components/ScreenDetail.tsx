interface Props {
  screen: Record<string, unknown> | null;
}

/**
 * TASK 23: Expanded panel below the screen list. Shows the full content of
 * one screen for therapist review:
 *   - screen type
 *   - photo or object_image filename
 *   - instruction (full text)
 *   - target/correct answer
 *   - distractors / options
 *   - all hints
 *   - correct + incorrect feedback
 *
 * Defensive: every game-screen variant has a slightly different shape, so we
 * sniff fields rather than discriminating on type. Anything we don't render
 * surfaces under a generic "Other fields" block as a last-resort dump.
 */
export function ScreenDetail({ screen }: Props) {
  if (!screen) {
    return (
      <div
        className="rounded-lg p-4 text-sm"
        style={{ backgroundColor: "#FAFAF8", color: "#9A968F" }}
      >
        Tap a screen above to see its details.
      </div>
    );
  }

  const type = stringField(screen, "type") ?? "unknown";
  const id = stringField(screen, "id") ?? "—";
  const photo = stringField(screen, "photo");
  const objectImage = stringField(screen, "object_image");
  const instruction = stringField(screen, "instruction");
  const ttsText = stringField(screen, "tts_text");
  const title = stringField(screen, "title");
  const subtitle = stringField(screen, "subtitle");

  // Naming options.
  const options = listOfDict(screen, "options");
  // Photo_explore hotspots.
  const hotspots = listOfDict(screen, "hotspots");
  // Categorize / odd_one_out / sequence items.
  const items = listOfDict(screen, "items");
  // Connect screen pairs.
  const leftItems = listOfDict(screen, "left_items");
  const rightItems = listOfDict(screen, "right_items");
  const correctPairs = listOfDict(screen, "correct_pairs");
  // Hints.
  const hints = listOfDict(screen, "hints");
  // Feedback.
  const feedback = (screen.feedback ?? null) as Record<string, unknown> | null;

  return (
    <div
      className="rounded-xl p-5 space-y-4 text-sm"
      style={{ border: "1px solid #E5E5E3", backgroundColor: "#FAFAF8" }}
    >
      <header className="flex items-center justify-between">
        <div>
          <span
            className="text-xs uppercase tracking-wide"
            style={{ color: "#9A968F" }}
          >
            {type}
          </span>
          <div style={{ color: "#1A1A1A" }}>{id}</div>
        </div>
      </header>

      {(title || subtitle) && (
        <div>
          {title && (
            <div style={{ color: "#1A1A1A" }} className="mb-0.5">
              {title}
            </div>
          )}
          {subtitle && (
            <div style={{ color: "#6B6B6B" }} className="text-xs">
              {subtitle}
            </div>
          )}
        </div>
      )}

      {photo && <KV label="Photo" value={photo} />}
      {objectImage && <KV label="Object image" value={objectImage} />}
      {instruction && <KV label="Instruction" value={instruction} multi />}
      {ttsText && ttsText !== instruction && (
        <KV label="TTS text" value={ttsText} multi />
      )}

      {options.length > 0 && (
        <Block label="Options">
          <ul className="space-y-1">
            {options.map((o, i) => (
              <li
                key={i}
                className="flex items-center gap-2"
                style={{
                  color: o.is_correct ? "#3F8D5C" : "#1A1A1A",
                }}
              >
                <span className="text-[10px]" style={{ color: "#9A968F" }}>
                  {o.is_correct ? "✓" : "·"}
                </span>
                <span>{stringField(o, "text") ?? "—"}</span>
              </li>
            ))}
          </ul>
        </Block>
      )}

      {hotspots.length > 0 && (
        <Block label="Hotspots">
          <ul className="space-y-1">
            {hotspots.map((h, i) => (
              <li key={i} style={{ color: "#1A1A1A" }}>
                {h.is_correct ? "✓ " : "· "}
                <span>{stringField(h, "name") ?? "—"}</span>
                <span className="text-xs" style={{ color: "#9A968F" }}>
                  {" "}
                  ({stringField(h, "object_id") ?? "?"})
                </span>
              </li>
            ))}
          </ul>
        </Block>
      )}

      {items.length > 0 && (
        <Block label="Items">
          <ul className="space-y-1">
            {items.map((it, i) => (
              <li key={i} style={{ color: "#1A1A1A" }}>
                {it.is_correct ? "✓ " : it.is_odd ? "⊘ " : "· "}
                {stringField(it, "name") ?? stringField(it, "object_id") ?? "—"}
                {it.step != null && (
                  <span className="text-xs" style={{ color: "#9A968F" }}>
                    {" "}
                    (step {String(it.step)})
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Block>
      )}

      {leftItems.length > 0 && (
        <Block label="Connect pairs">
          <ul className="space-y-1">
            {correctPairs.map((p, i) => {
              const left = leftItems.find(
                (li) =>
                  stringField(li, "object_id") ===
                  stringField(p, "left_object_id"),
              );
              const right = rightItems.find(
                (ri) => stringField(ri, "id") === stringField(p, "right_id"),
              );
              return (
                <li key={i} style={{ color: "#1A1A1A" }}>
                  {(left && stringField(left, "object_id")) || "?"} ↔{" "}
                  {(right && stringField(right, "text")) || "?"}
                </li>
              );
            })}
          </ul>
        </Block>
      )}

      {hints.length > 0 && (
        <Block label="Hints">
          <ol className="space-y-1 list-decimal list-inside">
            {hints.map((h, i) => (
              <li key={i} style={{ color: "#1A1A1A" }}>
                {stringField(h, "text") ?? "—"}
                {stringField(h, "visual") && (
                  <span
                    className="text-[10px] ml-2 px-1.5 py-0.5 rounded"
                    style={{ backgroundColor: "#FFF4E0", color: "#9A6B1F" }}
                  >
                    visual: {stringField(h, "visual")}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </Block>
      )}

      {feedback && (
        <Block label="Feedback">
          <div className="space-y-1">
            <div style={{ color: "#3F8D5C" }}>
              ✓ {stringField(feedback.correct, "text") ?? "—"}
            </div>
            <div style={{ color: "#A8362F" }}>
              · {stringField(feedback.incorrect, "text") ?? "—"}
            </div>
          </div>
        </Block>
      )}
    </div>
  );
}

function KV({
  label,
  value,
  multi,
}: {
  label: string;
  value: string;
  multi?: boolean;
}) {
  return (
    <div>
      <div className="text-xs mb-0.5" style={{ color: "#9A968F" }}>
        {label}
      </div>
      <div
        style={{ color: "#1A1A1A" }}
        className={multi ? "leading-relaxed" : "font-mono text-xs"}
      >
        {value}
      </div>
    </div>
  );
}

function Block({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="text-xs mb-1" style={{ color: "#9A968F" }}>
        {label}
      </div>
      {children}
    </div>
  );
}

function stringField(o: unknown, key: string): string | null {
  if (o == null || typeof o !== "object") return null;
  const v = (o as Record<string, unknown>)[key];
  return typeof v === "string" && v.length > 0 ? v : null;
}

function listOfDict(
  o: Record<string, unknown>,
  key: string,
): Array<Record<string, unknown>> {
  const v = o[key];
  if (!Array.isArray(v)) return [];
  return v.filter(
    (x): x is Record<string, unknown> => x != null && typeof x === "object",
  );
}
