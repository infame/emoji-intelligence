import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CornerDownLeft,
  LoaderCircle,
  Search,
  SearchX,
  X,
} from "lucide-react";
import { Button } from "./components/ui/button";
import { usageNotes } from "./editorial";
import "@fontsource-variable/dm-sans/wght.css";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./lighthouse-font.css";
import "./styles.css";

interface Entry {
  id: string;
  emoji: string;
  name: string;
  keywords: string[];
}

type Lookup<T> =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ready"; data: T }
  | { state: "error" };

async function lookup<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Catalog request failed: ${response.status}`);
  return response.json() as Promise<T>;
}

function codepoints(id: string) {
  return id
    .split("-")
    .map((point) => "U+" + point.toUpperCase())
    .join(" ");
}

function Brand() {
  return (
    <a className="brand" href="./" aria-label="Emoji Intelligence home">
      <span className="brand-mark" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      <span>Emoji Intelligence</span>
    </a>
  );
}

const examples = [
  { term: "beacon", title: "beacon", kind: "Keyword search", glyph: "🛙", id: "1f6d9", theme: "coast" },
  {
    term: "🙃",
    title: "upside-down face",
    kind: "Symbol search",
    glyph: "🙃",
    id: "1f643",
    theme: "apricot",
  },
];

function Examples({ onSearch }: { onSearch: (term: string) => void }) {
  return (
    <section aria-labelledby="examples-title" className="content-section">
      <div className="section-line">
        <h2 id="examples-title">Try a search</h2>
        <span className="rule" />
      </div>
      <div className="examples-grid">
        {examples.map((example) => (
          <button
            key={example.id}
            type="button"
            className={"specimen " + example.theme}
            onClick={() => onSearch(example.term)}
            aria-label={"Search for " + example.title}
          >
            <div className="specimen-art" aria-hidden="true">
              <span className="specimen-code">
                {example.theme === "coast" ? "LIGHTHOUSE · " : ""}
                {codepoints(example.id)}
              </span>
              <div className="art-rings">
                <i />
                <i />
                <i />
                <i />
              </div>
              <div className="art-field" />
              <span className="specimen-glyph glyph">{example.glyph}</span>
            </div>
            <div className="specimen-caption">
              <div>
                <span className="eyebrow">{example.kind}</span>
                <span className="specimen-title">{example.title}</span>
              </div>
              <span className="open-icon">
                <ArrowUpRight />
              </span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

function Detail({ entry, onRelated }: { entry: Entry; onRelated: (id: string) => void }) {
  const note = usageNotes[entry.id];
  return (
    <article aria-label="Catalog entry" className="detail-sheet">
      <div className="entry-header">
        <span className="entry-glyph glyph" aria-hidden="true">
          {entry.emoji}
        </span>
        <div>
          <span className="eyebrow">Catalog entry</span>
          <h2>{entry.name}</h2>
          <span className="code">{codepoints(entry.id)}</span>
        </div>
      </div>
      <section className="catalog-fields">
        <div className="field-heading">
          <h3>Keywords</h3>
          <span className="source-tag">CLDR 49</span>
        </div>
        <ul className="keywords">
          {entry.keywords.map((keyword) => (
            <li key={keyword}>{keyword}</li>
          ))}
        </ul>
      </section>
      {note && (
        <section className="usage" aria-label="Usage notes">
          <div className="field-heading">
            <h3>Usage notes</h3>
            <span className="source-tag">Editorial</span>
          </div>
          <p>{note.reading}</p>
          <div className="example-message">
            <span className="eyebrow">Example (synthetic)</span>
            <blockquote>{note.example}</blockquote>
          </div>
          <h4>Related emoji</h4>
          <div className="related-list">
            {note.related.map((item) => (
              <Button
                key={item.id}
                variant="outline"
                aria-label={"Open " + item.name}
                onClick={() => onRelated(item.id)}
              >
                <span className="glyph" aria-hidden="true">
                  {item.symbol}
                </span>
                {item.name}
                <ArrowUpRight size={14} aria-hidden="true" />
              </Button>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}

function App() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Lookup<Entry[]>>({ state: "idle" });
  const [detail, setDetail] = useState<Lookup<Entry>>({ state: "idle" });
  const [visibleCount, setVisibleCount] = useState(36);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const searchAbort = useRef<AbortController | undefined>(undefined);
  const entryAbort = useRef<AbortController | undefined>(undefined);
  const input = useRef<HTMLInputElement>(null);
  const detailPanel = useRef<HTMLDivElement>(null);
  const focusDetailOnOpen = useRef(false);
  const resultsPanel = useRef<HTMLElement>(null);
  const focusResults = useRef(false);
  const firstAddedResult = useRef<string | undefined>(undefined);
  const previousResult = useRef<string | undefined>(undefined);
  const requestedEntry = useRef<string | undefined>(undefined);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      searchAbort.current?.abort();
      entryAbort.current?.abort();
    },
    [],
  );

  useLayoutEffect(() => {
    if (focusDetailOnOpen.current && detailPanel.current) {
      focusDetailOnOpen.current = false;
      detailPanel.current.focus();
    }
  }, [detail]);

  useEffect(() => {
    if (firstAddedResult.current) {
      document.getElementById("result-" + firstAddedResult.current)?.focus();
      firstAddedResult.current = undefined;
    }
  }, [visibleCount]);

  useEffect(() => {
    if (focusResults.current && (results.state === "ready" || results.state === "error")) {
      resultsPanel.current?.focus();
      focusResults.current = false;
    }
  }, [results]);

  function search(value: string, delay = 0) {
    clearTimeout(timer.current);
    searchAbort.current?.abort();
    entryAbort.current?.abort();
    focusResults.current = delay === 0;
    firstAddedResult.current = undefined;
    setQuery(value);
    setDetail({ state: "idle" });
    setVisibleCount(36);
    const term = value.trim();
    if (!term) {
      setResults({ state: "idle" });
      return;
    }
    const controller = new AbortController();
    searchAbort.current = controller;
    setResults({ state: "loading" });
    timer.current = setTimeout(async () => {
      try {
        const { items } = await lookup<{ items: Entry[] }>(
          "/api/emojis?" + new URLSearchParams({ q: term }),
          controller.signal,
        );
        if (!controller.signal.aborted) setResults({ state: "ready", data: items });
      } catch {
        if (!controller.signal.aborted) setResults({ state: "error" });
      }
    }, delay);
  }

  async function openEntry(id: string) {
    entryAbort.current?.abort();
    const controller = new AbortController();
    entryAbort.current = controller;
    requestedEntry.current = id;
    focusDetailOnOpen.current = true;
    setDetail({ state: "loading" });
    try {
      const entry = await lookup<Entry>("/api/emojis/" + encodeURIComponent(id), controller.signal);
      if (!controller.signal.aborted) setDetail({ state: "ready", data: entry });
    } catch {
      if (!controller.signal.aborted) setDetail({ state: "error" });
    }
  }

  function backToResults() {
    entryAbort.current?.abort();
    setDetail({ state: "idle" });
    requestAnimationFrame(() => document.getElementById("result-" + previousResult.current)?.focus());
  }

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to search
      </a>
      <header className="mast">
        <div className="frame mast-inner">
          <Brand />
          <a href="#catalog-sources" className="mast-source">
            <BookOpen size={16} aria-hidden="true" />
            Catalog sources
            <ArrowDown size={13} aria-hidden="true" />
          </a>
        </div>
      </header>
      <main id="main" className="frame">
        <section className="search-section" aria-labelledby="page-title">
          <h1 id="page-title">
            Emoji <em>Explorer</em>
          </h1>
          <p className="intro">Find catalog names and keywords, with usage notes for selected emoji.</p>
          <form
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              search(query);
            }}
          >
            <label className="sr-only" htmlFor="emoji-search">
              Search the catalog
            </label>
            <div className="search-bar">
              <Search size={22} className="search-icon" aria-hidden="true" />
              <input
                id="emoji-search"
                type="search"
                ref={input}
                value={query}
                placeholder="Emoji, name or keyword"
                onChange={(e) => search(e.target.value, 200)}
                autoComplete="off"
                spellCheck={false}
              />
              {query && (
                <button
                  className="clear"
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    search("");
                    input.current?.focus();
                  }}
                >
                  <X size={18} />
                </button>
              )}
              <Button type="submit" className="submit">
                Search
                <CornerDownLeft size={16} aria-hidden="true" />
              </Button>
            </div>
          </form>
        </section>
        {detail.state !== "idle" ? (
          <div className="content-section detail-panel" ref={detailPanel} tabIndex={-1}>
            <Button variant="ghost" onClick={backToResults}>
              <ArrowLeft size={16} aria-hidden="true" />
              Back to results
            </Button>
            {detail.state === "loading" && (
              <div role="status" className="feedback">
                <LoaderCircle className="spin" />
                Opening entry…
              </div>
            )}
            {detail.state === "error" && (
              <div role="alert" className="feedback">
                This entry could not be loaded.
                <Button variant="outline" onClick={() => openEntry(requestedEntry.current!)}>
                  Try again
                </Button>
              </div>
            )}
            {detail.state === "ready" && <Detail entry={detail.data} onRelated={openEntry} />}
          </div>
        ) : results.state === "idle" ? (
          <Examples onSearch={search} />
        ) : (
          <section
            className="content-section results-panel"
            aria-label="Search results"
            ref={resultsPanel}
            tabIndex={-1}
          >
            <div className="section-line">
              <h2>Search results</h2>
              <span className="rule" />
              {results.state === "ready" && (
                <span className="count" role="status">
                  {results.data.length.toLocaleString("en")}{" "}
                  {results.data.length === 1 ? "match" : "matches"}
                </span>
              )}
            </div>
            {results.state === "loading" && (
              <div role="status" className="feedback">
                <LoaderCircle className="spin" />
                Searching…
              </div>
            )}
            {results.state === "error" && (
              <div role="alert" className="feedback">
                Search could not be completed.
                <Button variant="outline" onClick={() => search(query)}>
                  Try again
                </Button>
              </div>
            )}
            {results.state === "ready" &&
              (results.data.length ? (
                <>
                  <ul className="result-list">
                    {results.data.slice(0, visibleCount).map((entry) => (
                      <li key={entry.id}>
                        <button
                          type="button"
                          id={"result-" + entry.id}
                          className="result"
                          aria-label={"Open " + entry.name}
                          onClick={() => {
                            previousResult.current = entry.id;
                            openEntry(entry.id);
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
                      </li>
                    ))}
                  </ul>
                  {visibleCount < results.data.length && (
                    <Button
                      className="show-more"
                      variant="outline"
                      onClick={() => {
                        firstAddedResult.current = results.data[visibleCount].id;
                        setVisibleCount((n) => n + 36);
                      }}
                    >
                      Show more results
                    </Button>
                  )}
                </>
              ) : (
                <div className="empty">
                  <SearchX aria-hidden="true" />
                  <h2>No matches found</h2>
                  <p>Try another symbol or keyword.</p>
                  <Button variant="outline" onClick={() => search("beacon")}>
                    Search for beacon
                    <ArrowRight size={15} />
                  </Button>
                </div>
              ))}
          </section>
        )}
      </main>
      <footer id="catalog-sources" className="frame footer">
        <span>Catalog sources</span>
        <span>
          <a href="https://www.unicode.org/Public/18.0.0/emoji/emoji-test.txt">
            Unicode Emoji 18.0
            <ArrowUpRight />
          </a>
          <i> / </i>
          <a href="https://cldr.unicode.org/downloads/cldr-49">
            CLDR 49
            <ArrowUpRight />
          </a>
        </span>
      </footer>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
