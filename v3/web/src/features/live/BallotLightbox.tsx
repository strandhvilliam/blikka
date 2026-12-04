import { IconChevronLeft, IconChevronRight, IconMessage, IconMinus, IconPlus, IconX } from "@tabler/icons-react";
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { useShortcut } from "@ui-sdk/react/shortcuts";
import { useEffect, useRef, useState } from "react";
import type { BallotVote } from "@/api/ballots.ts";
import type { RoundRules } from "@/api/rounds.ts";
import { m } from "@/paraglide/messages.js";
import { EntryBadge, PickControl, ScoreControl } from "./BallotControls.tsx";
import {
  type BallotEntry,
  entryPhotoUrl,
  isSinglePick,
  padEntry,
  prefetchEntryPhoto,
  stepScore,
} from "./BallotView.logic.ts";

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

export function BallotLightbox({
  open,
  entries,
  activeIndex,
  rules,
  votesById,
  votedCount,
  savedIds,
  locked,
  onIndexChange,
  onClose,
  onVote,
  onUnvote,
  onToggleSaved,
}: {
  open: boolean;
  entries: ReadonlyArray<BallotEntry>;
  activeIndex: number;
  rules: RoundRules;
  votesById: ReadonlyMap<string, BallotVote>;
  votedCount: number;
  savedIds: ReadonlySet<string>;
  locked: boolean;
  onIndexChange: (next: number) => void;
  onClose: () => void;
  onVote: (submissionId: string, body: { value?: number; favorite?: boolean; note?: string | null }) => void;
  onUnvote: (submissionId: string) => void;
  onToggleSaved: (submissionId: string) => void;
}) {
  const [chromeVisible, setChromeVisible] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [viewedEntryId, setViewedEntryId] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    startTime: number;
    axis: "pending" | "x" | "y" | "pan";
    moved: boolean;
  } | null>(null);

  const current = entries[activeIndex] ?? null;

  if (current && viewedEntryId !== current.submission_id) {
    setViewedEntryId(current.submission_id);

    if (zoom !== 1 || pan.x !== 0 || pan.y !== 0) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  }

  const hasPrev = activeIndex > 0;
  const hasNext = activeIndex < entries.length - 1;

  useEffect(() => {
    if (!open) {
      return;
    }

    for (const offset of [1, -1, 2]) {
      const entry = entries[activeIndex + offset];

      if (entry) {
        prefetchEntryPhoto(entry.submission_id, "full");
      }
    }
  }, [open, activeIndex, entries]);
  const vote = current ? votesById.get(current.submission_id) : undefined;
  const saved = current ? savedIds.has(current.submission_id) : false;
  const single = isSinglePick(rules);
  const ratingActive = open && !locked && current !== null && rules.method === "rating";
  const pickActive = open && !locked && current !== null && rules.method === "pick";

  const handleScoreKey = (score: number | null) => {
    if (!current || locked || rules.method !== "rating") {
      return;
    }

    const currentValue = vote?.value ?? null;

    if (score === null || score === currentValue) {
      onUnvote(current.submission_id);
    } else {
      onVote(current.submission_id, { value: score });
    }
  };

  useShortcut("ArrowLeft", () => onIndexChange(activeIndex - 1), {
    layer: contentRef,
    when: () => open && hasPrev,
    description: m.vote_prev_photo(),
  });

  useShortcut("ArrowRight", () => onIndexChange(activeIndex + 1), {
    layer: contentRef,
    when: () => open && hasNext,
    description: m.vote_next_photo(),
  });

  useShortcut("f", () => onClose(), {
    layer: contentRef,
    when: () => open,
    description: m.vote_exit_fullscreen(),
  });

  useShortcut("1", () => handleScoreKey(1), { layer: contentRef, when: () => ratingActive });
  useShortcut("2", () => handleScoreKey(2), { layer: contentRef, when: () => ratingActive });
  useShortcut("3", () => handleScoreKey(3), { layer: contentRef, when: () => ratingActive });
  useShortcut("4", () => handleScoreKey(4), { layer: contentRef, when: () => ratingActive });
  useShortcut("5", () => handleScoreKey(5), { layer: contentRef, when: () => ratingActive });
  useShortcut("6", () => handleScoreKey(6), {
    layer: contentRef,
    when: () => ratingActive && rules.method === "rating" && rules.scale === 10,
  });
  useShortcut("7", () => handleScoreKey(7), {
    layer: contentRef,
    when: () => ratingActive && rules.method === "rating" && rules.scale === 10,
  });
  useShortcut("8", () => handleScoreKey(8), {
    layer: contentRef,
    when: () => ratingActive && rules.method === "rating" && rules.scale === 10,
  });
  useShortcut("9", () => handleScoreKey(9), {
    layer: contentRef,
    when: () => ratingActive && rules.method === "rating" && rules.scale === 10,
  });
  useShortcut("0", () => handleScoreKey(rules.method === "rating" && rules.scale === 10 ? 10 : null), {
    layer: contentRef,
    when: () => ratingActive,
  });
  useShortcut("Backspace", () => handleScoreKey(null), { layer: contentRef, when: () => ratingActive });
  useShortcut(
    "[",
    () => {
      if (!current || rules.method !== "rating") {
        return;
      }

      const next = stepScore(vote?.value ?? null, -1, rules.scale);

      if (next === null) {
        onUnvote(current.submission_id);
      } else {
        onVote(current.submission_id, { value: next });
      }
    },
    { layer: contentRef, when: () => ratingActive },
  );
  useShortcut(
    "]",
    () => {
      if (!current || rules.method !== "rating") {
        return;
      }

      const next = stepScore(vote?.value ?? null, 1, rules.scale);

      if (next !== null) {
        onVote(current.submission_id, { value: next });
      }
    },
    { layer: contentRef, when: () => ratingActive },
  );
  useShortcut(
    "b",
    () => {
      if (current) {
        onToggleSaved(current.submission_id);
      }
    },
    { layer: contentRef, when: () => open && !locked && current !== null },
  );
  useShortcut(
    "s",
    () => {
      if (!current || rules.method !== "pick") {
        return;
      }

      if (single) {
        onToggleSaved(current.submission_id);

        return;
      }

      if (vote) {
        onUnvote(current.submission_id);
      } else if (votedCount < rules.max_votes) {
        onVote(current.submission_id, {});
      }
    },
    { layer: contentRef, when: () => pickActive },
  );
  useShortcut(
    "w",
    () => {
      if (!current || !rules.favorite) {
        return;
      }

      if (rules.method === "rating") {
        if (!vote) {
          return;
        }
      } else if (!vote && votedCount >= rules.max_votes) {
        return;
      }

      onVote(current.submission_id, { favorite: !(vote?.favorite ?? false) });
    },
    { layer: contentRef, when: () => open && !locked && current !== null && rules.favorite },
  );

  const setZoomClamped = (next: number) => {
    const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(next.toFixed(2))));

    setZoom(clamped);

    if (clamped === 1) {
      setPan({ x: 0, y: 0 });
    }
  };

  const resetTransform = () => {
    const img = imgRef.current;

    if (img) {
      img.style.transition = "";
      img.style.transform = `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`;
    }
  };

  return (
    <Dialog
      open={open && current !== null}
      onOpenChange={(next) => {
        if (!next) {
          setZoom(1);
          setPan({ x: 0, y: 0 });
          setChromeVisible(true);
          onClose();
        }
      }}
    >
      <DialogBackdrop className="bg-black! transition-opacity! duration-180! ease-(--ease-snappy)! data-[ending-style]:opacity-0! data-[starting-style]:opacity-0!" />
      <DialogContent
        ref={contentRef}
        className="fixed! inset-0! m-0! flex h-dvh! max-h-none! w-screen! max-w-none! translate-0! flex-col rounded-none! border-0! bg-black! p-0! text-white shadow-none! transition-[opacity,scale]! duration-180! ease-(--ease-snappy)! data-[ending-style]:opacity-0! data-[starting-style]:opacity-0! motion-safe:data-[ending-style]:scale-[0.98]! motion-safe:data-[starting-style]:scale-[0.98]! motion-reduce:scale-100!"
      >
        {current && (
          <>
            <header
              className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 bg-linear-to-b from-black/80 via-black/45 to-transparent px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6 transition-opacity duration-180 ease-(--ease-snappy) ${
                chromeVisible ? "opacity-100" : "pointer-events-none opacity-0"
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <DialogTitle className="min-w-0 truncate text-sm font-medium text-white">
                  <EntryBadge entry={current} dark />
                </DialogTitle>
                <span className="shrink-0 font-mono text-xs text-white/55 tabular-nums">
                  {padEntry(activeIndex + 1)}/{padEntry(entries.length)}
                </span>
                {vote?.note && (
                  <span className="hidden items-center gap-1 rounded-full bg-white/12 px-2 py-0.5 text-[0.6875rem] text-white/80 sm:inline-flex">
                    <IconMessage aria-hidden size={12} />
                    {m.vote_note_label()}
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <div className="hidden items-center gap-1 rounded-full bg-white/10 p-1 backdrop-blur-md sm:flex">
                  <button
                    type="button"
                    aria-label={m.vote_zoom_out()}
                    disabled={zoom <= MIN_ZOOM}
                    onClick={() => setZoomClamped(zoom / 1.4)}
                    className="flex size-7 items-center justify-center rounded-full text-white transition-colors duration-150 ease-(--ease-snappy) disabled:opacity-35 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/15"
                  >
                    <IconMinus aria-hidden size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label={m.vote_zoom_reset()}
                    onClick={() => setZoomClamped(1)}
                    className="min-w-11 px-1 text-center font-mono text-xs text-white/85 tabular-nums"
                  >
                    {Math.round(zoom * 100)}%
                  </button>
                  <button
                    type="button"
                    aria-label={m.vote_zoom_in()}
                    disabled={zoom >= MAX_ZOOM}
                    onClick={() => setZoomClamped(zoom * 1.4)}
                    className="flex size-7 items-center justify-center rounded-full text-white transition-colors duration-150 ease-(--ease-snappy) disabled:opacity-35 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/15"
                  >
                    <IconPlus aria-hidden size={14} />
                  </button>
                </div>

                <DialogClose
                  aria-label={m.vote_exit_fullscreen()}
                  className="flex size-9 items-center justify-center rounded-full border-0 bg-white/12 text-white shadow-none backdrop-blur-md transition-[scale,background-color] delay-0 duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[background-color] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22"
                >
                  <IconX aria-hidden size={18} />
                </DialogClose>
              </div>
            </header>

            <div
              ref={stageRef}
              onWheel={(event) => {
                if (Math.abs(event.deltaY) < 4) {
                  return;
                }

                const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;

                setZoomClamped(zoom * factor);
              }}
              onDoubleClick={() => setZoomClamped(zoom > 1 ? 1 : 2.2)}
              onPointerDown={(event) => {
                if (event.button !== 0 || dragRef.current) {
                  return;
                }

                event.currentTarget.setPointerCapture(event.pointerId);
                dragRef.current = {
                  pointerId: event.pointerId,
                  startX: event.clientX,
                  startY: event.clientY,
                  startPanX: pan.x,
                  startPanY: pan.y,
                  startTime: performance.now(),
                  axis: zoom > 1 ? "pan" : "pending",
                  moved: false,
                };
              }}
              onPointerMove={(event) => {
                const drag = dragRef.current;

                if (!drag || drag.pointerId !== event.pointerId) {
                  return;
                }

                const dx = event.clientX - drag.startX;
                const dy = event.clientY - drag.startY;
                const img = imgRef.current;

                if (!img) {
                  return;
                }

                if (drag.axis === "pan") {
                  drag.moved = true;
                  img.style.transition = "none";
                  img.style.transform = `translate3d(${drag.startPanX + dx}px, ${drag.startPanY + dy}px, 0) scale(${zoom})`;

                  return;
                }

                if (drag.axis === "pending") {
                  if (Math.hypot(dx, dy) < 12) {
                    return;
                  }

                  drag.axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
                }

                if (drag.axis === "x") {
                  drag.moved = true;
                  const atEdge = (dx > 0 && !hasPrev) || (dx < 0 && !hasNext);
                  const offset = atEdge ? Math.sign(dx) * (1 - 1 / (1 + Math.abs(dx) / 160)) * 84 : dx;

                  img.style.transition = "none";
                  img.style.transform = `translate3d(${offset}px, 0, 0) scale(1)`;
                }
              }}
              onPointerUp={(event) => {
                const drag = dragRef.current;

                if (!drag || drag.pointerId !== event.pointerId) {
                  return;
                }

                dragRef.current = null;
                const dx = event.clientX - drag.startX;
                const dy = event.clientY - drag.startY;
                const elapsed = Math.max(1, performance.now() - drag.startTime);

                if (drag.axis === "pan") {
                  if (drag.moved) {
                    setPan({ x: drag.startPanX + dx, y: drag.startPanY + dy });
                  }

                  return;
                }

                if (!drag.moved) {
                  setChromeVisible((visible) => !visible);

                  return;
                }

                if (drag.axis === "x") {
                  const velocity = Math.abs(dx) / elapsed;
                  const threshold = Math.min(120, Math.max(52, window.innerWidth * 0.16));

                  if ((Math.abs(dx) >= threshold || velocity > 0.22) && dx > 0 && hasPrev) {
                    onIndexChange(activeIndex - 1);
                  } else if ((Math.abs(dx) >= threshold || velocity > 0.22) && dx < 0 && hasNext) {
                    onIndexChange(activeIndex + 1);
                  }

                  resetTransform();
                }
              }}
              onPointerCancel={() => {
                dragRef.current = null;
                resetTransform();
              }}
              className="relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden px-3 py-16 select-none"
            >
              <img
                ref={imgRef}
                key={current.submission_id}
                src={entryPhotoUrl(current.submission_id, "full")}
                alt={`${m.vote_entry({ n: current.number })} · ${current.topic_name}`}
                draggable={false}
                decoding="async"
                fetchPriority="high"
                style={{
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                }}
                className="max-h-full max-w-full object-contain motion-safe:transition-transform motion-safe:duration-180 motion-safe:ease-(--ease-snappy)"
              />

              {hasPrev && (
                <button
                  type="button"
                  aria-label={m.vote_prev_photo()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onIndexChange(activeIndex - 1);
                  }}
                  className={`absolute left-3 hidden size-11 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[opacity,background-color] sm:flex [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22 ${
                    chromeVisible ? "opacity-100" : "pointer-events-none opacity-0"
                  }`}
                >
                  <IconChevronLeft aria-hidden size={22} />
                </button>
              )}

              {hasNext && (
                <button
                  type="button"
                  aria-label={m.vote_next_photo()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onIndexChange(activeIndex + 1);
                  }}
                  className={`absolute right-3 hidden size-11 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[opacity,background-color] sm:flex [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22 ${
                    chromeVisible ? "opacity-100" : "pointer-events-none opacity-0"
                  }`}
                >
                  <IconChevronRight aria-hidden size={22} />
                </button>
              )}
            </div>

            <footer
              className={`absolute inset-x-0 bottom-0 z-20 bg-linear-to-t from-black/85 via-black/55 to-transparent px-4 pt-8 pb-[max(1.25rem,env(safe-area-inset-bottom))] transition-opacity duration-180 ease-(--ease-snappy) ${
                chromeVisible ? "opacity-100" : "pointer-events-none opacity-0"
              }`}
            >
              <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
                <div className="rounded-2xl border border-white/12 bg-black/55 p-3 backdrop-blur-xl">
                  {rules.method === "rating" ? (
                    <ScoreControl
                      entry={current}
                      scale={rules.scale}
                      value={vote?.value ?? null}
                      favoriteAllowed={rules.favorite}
                      isFavorite={vote?.favorite === true}
                      saved={saved}
                      disabled={locked}
                      dark
                      compact
                      onChange={(next) =>
                        next === null ? onUnvote(current.submission_id) : onVote(current.submission_id, { value: next })
                      }
                      onToggleFavorite={(favorite) => onVote(current.submission_id, { favorite })}
                      onToggleSaved={() => onToggleSaved(current.submission_id)}
                    />
                  ) : (
                    <PickControl
                      entry={current}
                      rules={rules}
                      vote={vote}
                      votedCount={votedCount}
                      saved={saved}
                      disabled={locked}
                      dark
                      onPick={() => onVote(current.submission_id, {})}
                      onUnpick={() => onUnvote(current.submission_id)}
                      onToggleFavorite={(favorite) => onVote(current.submission_id, { favorite })}
                      onToggleSaved={() => onToggleSaved(current.submission_id)}
                    />
                  )}
                </div>

                <div className="hidden flex-wrap items-center justify-center gap-x-4 gap-y-1 font-mono text-[0.6875rem] text-white/50 sm:flex">
                  <span>← → {m.vote_shortcut_navigate()}</span>
                  {rules.method === "rating" ? (
                    <span>
                      {rules.scale === 10 ? "1–0" : "1–5"} {m.vote_shortcut_rate()}
                    </span>
                  ) : !isSinglePick(rules) ? (
                    <span>S {m.vote_shortcut_pick()}</span>
                  ) : null}
                  {rules.favorite && <span>W {m.vote_shortcut_favorite()}</span>}
                  <span>B {m.vote_shortcut_save()}</span>
                  <span>F / Esc {m.vote_exit_fullscreen()}</span>
                </div>
              </div>
            </footer>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
