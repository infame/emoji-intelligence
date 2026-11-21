import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { WritingTool, type WritingMode } from "./writing-tool";

const modes = [
  { id: "explorer", name: "Explorer" },
  { id: "checker", name: "Context Checker" },
  { id: "composer", name: "Composer" },
  { id: "tone", name: "Tone Simulator" },
] as const;
type Mode = "explorer" | WritingMode;

function modeFromURL(): Mode {
  const id = new URLSearchParams(window.location.search).get("mode");
  return modes.find((mode) => mode.id === id)?.id ?? "explorer";
}

function modeHref(mode: Mode) {
  return window.location.pathname + (mode === "explorer" ? "" : `?mode=${mode}`);
}

export function AppShell({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState(modeFromURL);
  const [draft, setDraft] = useState("");
  const main = useRef<HTMLElement>(null);
  const previousMode = useRef(mode);

  useEffect(() => {
    const onPopState = () => setMode(modeFromURL());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    const name = modes.find((item) => item.id === mode)!.name;
    document.title = (mode === "explorer" ? "Emoji Explorer" : name) + " · Emoji Intelligence";
    if (previousMode.current !== mode) {
      previousMode.current = mode;
      main.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [mode]);

  function navigate(event: MouseEvent<HTMLAnchorElement>, next: Mode) {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey ||
        event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (mode === next) return;
    window.history.pushState(null, "", modeHref(next));
    setMode(next);
  }

  return (
    <>
      <a className="skip-link" href={window.location.pathname + window.location.search + "#main"}>Skip to content</a>
      <header className="mast">
        <div className="frame mast-inner">
          <a className="brand" href={modeHref("explorer")}
            aria-label="Emoji Intelligence home">
            <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
            <span>Emoji Intelligence</span>
          </a>
          <nav aria-label="Tools" className="tool-nav">
            {modes.map((item) => (
              <a key={item.id} href={modeHref(item.id)} onClick={(event) => navigate(event, item.id)}
                aria-current={mode === item.id ? "page" : undefined}>
                {item.name}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main id="main" className="frame" ref={main} tabIndex={-1}
        aria-labelledby={mode === "explorer" ? "page-title" : "tool-title"}>
        {mode === "explorer"
          ? children
          : <WritingTool key={mode} mode={mode} text={draft} onTextChange={setDraft} />}
      </main>
      <footer id="catalog-sources" className="frame footer">
        <span>Catalog sources</span>
        <span>
          <a href="https://www.unicode.org/Public/18.0.0/emoji/emoji-test.txt">Unicode Emoji 18.0<ArrowUpRight /></a>
          <i> / </i>
          <a href="https://cldr.unicode.org/downloads/cldr-49">CLDR 49<ArrowUpRight /></a>
        </span>
        <a href="./engineering/">Engineering case study</a>
      </footer>
    </>
  );
}
