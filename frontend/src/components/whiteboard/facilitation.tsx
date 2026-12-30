import { useEffect, useState } from "react";
import type { Voting } from "./use-facilitation";
import type { BoardElement } from "./types";

// The screen parts of the timer and voting.

const panel = "rounded-2xl border border-line bg-card shadow-lg";
const small = "cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-semibold hover:bg-line/60";

// a short beep when time is up. Browsers may block sound, that is fine.
const beep = () => {
  try {
    const audio = new AudioContext();
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    volume.gain.value = 0.1;
    tone.connect(volume).connect(audio.destination);
    tone.start();
    tone.stop(audio.currentTime + 0.4);
    tone.onended = () => audio.close();
  } catch {
    // no sound on this device
  }
};

export function TimerChip({ endsAt, canEdit, onStop }: { endsAt: number; canEdit: boolean; onStop: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));
  const done = left === 0;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    // only if it ran out now, not when the board is opened afterwards
    if (done && Date.now() - endsAt < 2000) beep();
  }, [done, endsAt]);

  return (
    <div role="timer" className={`flex items-center gap-3 px-4 py-2 ${panel} ${done ? "border-clay text-clay" : ""}`}>
      <span className="font-display text-xl font-semibold tabular-nums">
        {done ? "Time is up" : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}
      </span>
      {canEdit && (
        <button onClick={onStop} className={small}>{done ? "Close" : "Stop"}</button>
      )}
    </div>
  );
}

export function TimerMenu({ onStart }: { onStart: (seconds: number) => void }) {
  return (
    <details className="relative">
      <summary className={`list-none ${small}`}>Timer</summary>
      <div className={`absolute right-0 z-20 mt-2 w-36 p-1.5 ${panel}`}>
        {[1, 3, 5, 10, 15].map((minutes) => (
          <button
            key={minutes}
            onClick={(e) => {
              onStart(minutes * 60);
              e.currentTarget.closest("details")!.open = false;
            }}
            className={`block w-full text-left ${small}`}
          >
            {minutes} {minutes === 1 ? "minute" : "minutes"}
          </button>
        ))}
      </div>
    </details>
  );
}

export function VoteMenu({ onStart }: { onStart: (votes: number) => void }) {
  return (
    <details className="relative">
      <summary className={`list-none ${small}`}>Vote</summary>
      <div className={`absolute right-0 z-20 mt-2 w-44 p-1.5 ${panel}`}>
        <p className="px-2.5 py-1 text-xs text-muted">Start a vote. Each person gets:</p>
        {[1, 3, 5, 10].map((votes) => (
          <button
            key={votes}
            onClick={(e) => {
              onStart(votes);
              e.currentTarget.closest("details")!.open = false;
            }}
            className={`block w-full text-left ${small}`}
          >
            {votes} {votes === 1 ? "vote" : "votes"}
          </button>
        ))}
      </div>
    </details>
  );
}

// the running vote, or its results
export function VotingCard({
  voting,
  items,
  manages,
  onEnd,
  onClear,
  onShow,
}: {
  voting: Voting;
  items: BoardElement[];
  manages: boolean;
  onEnd: () => void;
  onClear: () => void;
  onShow: (element: BoardElement) => void;
}) {
  const ranked = voting.totals
    ? items
        .map((e) => ({ e, count: voting.totals![e.id] ?? 0 }))
        .filter((r) => r.count > 0)
        .sort((a, b) => b.count - a.count)
    : [];

  return (
    <div className={`w-72 max-w-full px-4 py-3 ${panel}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">{voting.open ? "Voting is on" : "Voting results"}</p>
        {manages && (
          <button onClick={voting.open ? onEnd : onClear} className={small}>
            {voting.open ? "End vote" : "Clear"}
          </button>
        )}
      </div>
      {voting.open ? (
        <p className="text-xs text-muted">
          You have {voting.perPerson - voting.used} of {voting.perPerson} votes left. {voting.voters}{" "}
          {voting.voters === 1 ? "person has" : "people have"} voted. Totals show when the vote ends.
        </p>
      ) : ranked.length === 0 ? (
        <p className="text-xs text-muted">Nobody voted.</p>
      ) : (
        <ol className="mt-1 max-h-48 overflow-y-auto">
          {ranked.map(({ e, count }) => (
            <li key={e.id}>
              <button onClick={() => onShow(e)} className={`flex w-full justify-between gap-3 text-left ${small}`}>
                <span className="truncate">{e.data.text || e.data.type}</span>
                <span className="shrink-0 text-forest">{count}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// the buttons on one item while voting, or its total afterwards
export function VoteBadge({
  voting,
  id,
  style,
  onVote,
}: {
  voting: Voting;
  id: string;
  style: React.CSSProperties;
  onVote: (delta: 1 | -1) => void;
}) {
  const mine = voting.mine[id] ?? 0;
  const total = voting.totals?.[id] ?? 0;
  if (!voting.open && total === 0) return null;

  const button = "flex h-6 w-6 cursor-pointer items-center justify-center rounded-full font-bold hover:bg-line disabled:cursor-default disabled:opacity-35";
  return (
    <div
      style={style}
      className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full border border-line bg-card px-1 text-xs shadow-md"
    >
      {voting.open ? (
        <>
          {mine > 0 && (
            <>
              <button onClick={() => onVote(-1)} aria-label="Take back a vote" className={button}>&minus;</button>
              <span className="font-bold text-forest">{mine}</span>
            </>
          )}
          <button onClick={() => onVote(1)} disabled={voting.used >= voting.perPerson} aria-label="Vote for this" className={button}>+</button>
        </>
      ) : (
        <span className="px-2 py-1 font-bold text-forest">{total} {total === 1 ? "vote" : "votes"}</span>
      )}
    </div>
  );
}
