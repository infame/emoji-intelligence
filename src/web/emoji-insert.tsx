import { useEffect, useId, useRef, useState } from "react";
import { SmilePlus } from "lucide-react";
import type { Entry } from "./catalog-entry";
import "./emoji-insert.css";

type Choice = Pick<Entry, "emoji" | "name">;
const common: Choice[] = [
  { emoji: "\u{1F642}", name: "slightly smiling face" },
  { emoji: "\u{1F602}", name: "face with tears of joy" },
  { emoji: "\u2764\uFE0F", name: "red heart" },
  { emoji: "\u{1F44D}", name: "thumbs up" },
  { emoji: "\u{1F64F}", name: "folded hands" },
  { emoji: "\u{1F389}", name: "party popper" },
  { emoji: "\u{1F440}", name: "eyes" },
  { emoji: "\u{1F643}", name: "upside-down face" },
];

export function EmojiInsert({ onPick }: { onPick: (glyph: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ term: string; choices?: Choice[] }>();
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const panel = useId();
  const term = query.trim();
  useEffect(() => {
    if (open) search.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open || !term) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("./api/emojis?" + new URLSearchParams({ q: term }), { signal: controller.signal });
        if (!response.ok) throw new Error("Catalog unavailable");
        const { items } = await response.json() as { items: Entry[] };
        if (!controller.signal.aborted) setResult({ term, choices: items });
      } catch {
        if (!controller.signal.aborted) setResult({ term });
      }
    }, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, term]);

  const choices = term ? result?.term === term ? result.choices : undefined : common;
  const error = term && result?.term === term && !choices;
  const visible = choices?.slice(0, 24);
  function close() {
    setOpen(false);
    setQuery("");
    setResult(undefined);
  }

  return <div className="emoji-insert" onKeyDown={event => {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      close();
      trigger.current?.focus();
    }
  }}>
    <button type="button" className="emoji-insert-trigger" ref={trigger} aria-expanded={open}
      aria-controls={open ? panel : undefined} onClick={() => open ? close() : setOpen(true)}>
      <SmilePlus size={17} aria-hidden="true" /> Add emoji
    </button>
    {open && <div className="emoji-insert-panel" id={panel} role="group" aria-label="Choose an emoji">
      <input ref={search} type="search" aria-label="Find an emoji" placeholder="Search emoji by name" value={query}
        onChange={event => setQuery(event.currentTarget.value)}
        onKeyDown={event => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (choices?.length === 1) { close(); onPick(choices[0].emoji); }
          else event.currentTarget.parentElement?.querySelector<HTMLButtonElement>("button")?.focus();
        }} />
      {visible && visible.length > 0 && <div className="emoji-insert-grid">
        {visible.map(item => <button key={item.emoji} type="button" className="glyph" title={item.name}
          aria-label={`Insert ${item.name}`} onClick={() => { close(); onPick(item.emoji); }}>
          {item.emoji}
        </button>)}
      </div>}
      {term && <p role="status">{error ? "Emoji search is unavailable. Try another search or paste an emoji." :
        !choices ? "Searching…" : !choices.length ? "No matching emoji." :
        choices.length > 24 ? "Showing the first 24 matches. Refine your search for more." :
        `${choices.length} ${choices.length === 1 ? "match" : "matches"}`}</p>}
    </div>}
  </div>;
}
