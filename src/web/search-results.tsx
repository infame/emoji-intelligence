import { useLayoutEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { CopyButton } from "./copy-button";
import type { Entry } from "./catalog-entry";
import { Button } from "./components/ui/button";

const RESULTS_PER_PAGE = 36;

interface SearchResultsProps {
  entries: Entry[];
  active: boolean;
  onOpen: (id: string) => void;
}

export function SearchResults({ entries, active, onOpen }: SearchResultsProps) {
  const [visibleCount, setVisibleCount] = useState(RESULTS_PER_PAGE);
  const firstAddedResult = useRef<string | undefined>(undefined);
  const previousResult = useRef<HTMLButtonElement | null>(null);

  useLayoutEffect(() => {
    if (active && previousResult.current) {
      previousResult.current.focus();
      previousResult.current = null;
    }
  }, [active]);

  useLayoutEffect(() => {
    if (firstAddedResult.current) {
      document.getElementById("result-" + firstAddedResult.current)?.focus();
      firstAddedResult.current = undefined;
    }
  }, [visibleCount]);

  return (
    <>
      <ul className="result-list">
        {entries.slice(0, visibleCount).map((entry) => (
          <li key={entry.id}>
            <button
              type="button"
              id={"result-" + entry.id}
              className="result"
              aria-label={"Open " + entry.name}
              onClick={(event) => {
                previousResult.current = event.currentTarget;
                onOpen(entry.id);
              }}
            >
              <span className="result-glyph glyph" aria-hidden="true">
                {entry.emoji}
              </span>
              <span className="result-copy">
                <strong>{entry.name}</strong>
                <small>{entry.keywords.slice(0, 4).join(" · ")}</small>
              </span>
              <ArrowRight size={18} aria-hidden="true" />
            </button>
            <CopyButton value={entry.emoji} label={`Copy ${entry.name} emoji`} />
          </li>
        ))}
      </ul>
      {visibleCount < entries.length && (
        <Button
          className="show-more"
          variant="outline"
          onClick={() => {
            firstAddedResult.current = entries[visibleCount].id;
            setVisibleCount((count) => count + RESULTS_PER_PAGE);
          }}
        >
          Show more results
        </Button>
      )}
    </>
  );
}
