import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent } from "react";
import { flushSync } from "react-dom";
import { ArrowRight, ClipboardPaste, LoaderCircle } from "lucide-react";
import type { AnalysisResult as Analysis } from "../analysis-rules";
import { isEmojiReaction } from "../emoji-reaction";
import { CopyButton } from "./copy-button";
import { EmojiInsert } from "./emoji-insert";
import { Button } from "./components/ui/button";
import "./writing-tool.css";

const tools = {
  checker: {
    title: ["Context", "Checker"],
    description: "See how the emoji in your message might come across.",
    action: "Check context",
    example: "Another Friday release \u{1F642}",
  },
  composer: {
    title: ["Emoji", "Composer"],
    description: "Choose a style and explore ways to add emoji to your message.",
    action: "Compose variants",
    example: "Meet me by the library at 10:30.",
  },
  tone: {
    title: ["Tone", "Simulator"],
    description: "Read the overall tone of your message and explore how a particular reader might take it.",
    action: "Simulate tone",
    example: "I’m still waiting for a reply.",
  },
} as const;

export type WritingMode = keyof typeof tools;

type RequestState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ready"; data: Analysis }
  | { kind: "failed"; message: string };

const sources = {
  catalog: "Catalog lookup",
  rules: "Rule-based suggestions",
  model: "Model response",
  none: "No model call",
};

function Choice({ label, options, value, onChange }: {
  label: string; options: readonly string[]; value: string; onChange: (value: string) => void;
}) {
  return (
    <label className="tool-choice">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.currentTarget.value)}>
        {options.map((option) => (
          <option key={option} value={option}>{option[0].toUpperCase() + option.slice(1)}</option>
        ))}
      </select>
    </label>
  );
}

function Original({ original, occurrences }: Pick<Analysis, "original" | "occurrences">) {
  const pieces = [];
  let cursor = 0;
  for (const occurrence of occurrences) {
    pieces.push(original.slice(cursor, occurrence.start));
    pieces.push(<mark key={occurrence.start}>{occurrence.original}</mark>);
    cursor = occurrence.end;
  }
  pieces.push(original.slice(cursor));
  return <blockquote className="analysis-original" dir="auto">{pieces}</blockquote>;
}

function AnalysisResult({ data, language, audience }: { data: Analysis; language: string; audience: string }) {
  const reactionOnly = isEmojiReaction(data.original, data.occurrences);
  if (data.mode === "tone" && data.overall) {
    return (
      <section aria-label="Analysis result" className="tool-result tone-result">
        <section aria-labelledby="overall-tone-title">
          <div className="tool-result-heading">
            <h2 id="overall-tone-title">Overall tone</h2>
            <span className="source-tag">{reactionOnly ? "Local emoji rules" : "Local wording rules"}</span>
          </div>
          {data.overall.quote && <p className="tone-cue"><q dir="auto">{data.overall.quote}</q></p>}
          <p className="tone-reading" lang={language}>{data.overall.reading}</p>
          <CopyButton value={data.overall.reading} label="Copy tone reading" text="Copy reading" />
        </section>
        <section aria-labelledby="audience-tone-title">
          <div className="tone-secondary-heading">
            <h3 id="audience-tone-title">{reactionOnly ? "Emoji in this message" : `How a ${audience} might read it`}</h3>
            <span className="source-tag">{sources[data.source]}</span>
          </div>
          {data.notice && <p className="analysis-notice" lang={language}>{data.notice}</p>}
          <ul className="tool-readings" lang={language}>{data.readings.map((reading, index) => <li key={index}>{reading}</li>)}</ul>
        </section>
        <section aria-labelledby="original-tone-title">
          <div className="original-heading"><h3 id="original-tone-title">Original message</h3>
            <CopyButton value={data.original} label="Copy original message" /></div>
          <Original original={data.original} occurrences={data.occurrences} />
          {data.occurrences.length > 0 && (
            <p className="detected-count">{data.occurrences.length} emoji detected in the original.</p>
          )}
        </section>
      </section>
    );
  }
  const variants = data.variants.filter(variant => variant !== data.original);
  return (
    <section aria-label="Analysis result" className="tool-result">
      <div className="tool-result-heading"><h2>Result</h2><span className="source-tag">{sources[data.source]}</span></div>
      <div className="original-heading"><h3>Original message</h3>
        <CopyButton value={data.original} label="Copy original message" /></div>
      <Original original={data.original} occurrences={data.occurrences} />
      {data.occurrences.length > 0 && (
        <p className="detected-count">{data.occurrences.length} emoji detected in the original.</p>
      )}
      {data.notice && <p className="analysis-notice" lang={language}>{data.notice}</p>}
      {data.readings.length > 0 && <>
        <h3>{data.mode === "composer" ? "Style notes" : "Possible readings"}</h3>
        <ul className="tool-readings" lang={language}>{data.readings.map((reading, index) => <li key={index}>{reading}</li>)}</ul>
      </>}
      {variants.length > 0 && <>
        <h3>{data.mode === "composer" ? "Variants" : "Suggested wording"}</h3>
        <ul className="tool-variants">{variants.map((variant, index) => (
          <li key={variant} className="tool-variant"><span dir="auto">{variant}</span>
            <CopyButton value={variant} label={`Copy variant ${index + 1}`} /></li>
        ))}</ul>
      </>}
    </section>
  );
}

type EditSide = "before" | "after";
type InsertedEdit = {
  before: { text: string; start: number; end: number };
  after: { text: string; start: number; end: number };
  side: EditSide;
  pending?: EditSide;
};

type WritingToolProps = {
  mode: WritingMode;
  text: string;
  onTextChange: (text: string) => void;
};

export function WritingTool({ mode, text, onTextChange }: WritingToolProps) {
  const tool = tools[mode];
  const overLimit = text.length > 1000;
  const [audience, setAudience] = useState("colleague");
  const [language, setLanguage] = useState("en");
  const [style, setStyle] = useState("professional");
  const [density, setDensity] = useState("moderate");
  const [request, setRequest] = useState<RequestState>({ kind: "idle" });
  const inFlight = useRef<AbortController | null>(null);
  const pendingPaste = useRef<symbol | null>(null);
  const [pasteNotice, setPasteNotice] = useState("");
  const editor = useRef<HTMLTextAreaElement>(null);
  const lastInsert = useRef<InsertedEdit | null>(null);
  const output = useRef<HTMLDivElement>(null);
  useEffect(() => () => {
    inFlight.current?.abort();
    pendingPaste.current = null;
  }, []);
  useLayoutEffect(() => {
    if (request.kind !== "loading") return;
    // Move to the output on submission only. A late reply must not interrupt editing.
    const panel = output.current;
    panel?.focus({ preventScroll: true });
    if (window.matchMedia("(max-width: 680px)").matches) panel?.scrollIntoView({ block: "start" });
  }, [request.kind]);

  function invalidate() {
    pendingPaste.current = null;
    setPasteNotice("");
    inFlight.current?.abort();
    setRequest({ kind: "idle" });
  }

  function changeText(value: string) {
    invalidate();
    onTextChange(value);
  }

  function handleDraftInput(event: ChangeEvent<HTMLTextAreaElement>) {
    const field = event.currentTarget;
    const edit = lastInsert.current;
    const type = (event.nativeEvent as InputEvent).inputType;
    const side = type === "historyUndo" ? "before" : type === "historyRedo" ? "after" : undefined;
    changeText(field.value);
    if (!edit || !side || (edit.side === side && edit.pending !== side)) {
      lastInsert.current = null;
      return;
    }
    // WebKit can undo adjacent typing and a picker/paste replacement in the same transaction.
    // Let its history run first, then restore the single edit the visitor asked to undo or redo.
    edit.side = edit.pending = side;
    requestAnimationFrame(() => {
      if (lastInsert.current !== edit || edit.pending !== side || editor.current !== field) return;
      delete edit.pending;
      const target = edit[side];
      if (field.value === target.text) return;
      flushSync(() => changeText(target.text));
      field.setSelectionRange(target.start, target.end);
    });
  }

  function insertAtSelection(value: string) {
    const field = editor.current;
    if (!field) return;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const edited = text.slice(0, start) + value + text.slice(end);
    field.focus();
    field.setSelectionRange(start, end);
    // A native edit keeps replacement, undo and redo in the textarea's editing history.
    let inserted = false;
    try {
      inserted = document.execCommand("insertText", false, value) && field.value === edited;
    } catch {
      // Browsers without insertText can still replace the exact selection.
    }
    const caret = start + value.length;
    if (!inserted) {
      flushSync(() => changeText(edited));
      field.setSelectionRange(caret, caret);
    }
    lastInsert.current = {
      before: { text, start, end },
      after: { text: edited, start: caret, end: caret },
      side: "after",
    };
  }

  async function pasteDraft() {
    const field = editor.current;
    if (!field) return;
    const ticket = Symbol();
    pendingPaste.current = ticket;
    const focused = document.activeElement;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const stillCurrent = () => pendingPaste.current === ticket && document.activeElement === focused &&
      field.selectionStart === start && field.selectionEnd === end;
    setPasteNotice("");
    try {
      const contents = await navigator.clipboard.readText();
      if (!stillCurrent()) return;
      if (contents) {
        insertAtSelection(contents.replace(/\r\n?/g, "\n"));
        return;
      }
      setPasteNotice("The clipboard has no text to paste.");
    } catch {
      if (!stillCurrent()) return;
      setPasteNotice("Use your device’s Paste command in the message field (Ctrl+V or Cmd+V).");
    }
    field.focus();
    field.setSelectionRange(start, end);
  }

  async function analyze() {
    if (overLimit || !text.trim() || (inFlight.current && !inFlight.current.signal.aborted)) return;
    pendingPaste.current = null;
    const controller = new AbortController();
    inFlight.current = controller;
    setRequest({ kind: "loading" });
    const options = mode === "composer" ? { style, density } : { audience };
    try {
      const response = await fetch("./api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, text, locale: language, ...options }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const message = response.status === 429
          ? "This tool is at its usage limit. Your message is still here."
          : "Analysis is unavailable. Your message is still here.";
        if (!controller.signal.aborted) setRequest({ kind: "failed", message });
        return;
      }
      const data: Analysis = await response.json();
      if (data?.mode !== mode || data.original !== text || !Object.hasOwn(sources, data.source) ||
          (data.overall !== undefined && (data.overall?.source !== "rules" || typeof data.overall.reading !== "string" ||
            (data.overall.quote !== undefined && (typeof data.overall.quote !== "string" || !text.includes(data.overall.quote))))) ||
          !Array.isArray(data.occurrences) || !Array.isArray(data.readings) || !Array.isArray(data.variants)) {
        throw new Error("Unexpected analysis response.");
      }
      if (!controller.signal.aborted) setRequest({ kind: "ready", data });
    } catch {
      if (!controller.signal.aborted) {
        setRequest({ kind: "failed", message: "Analysis is unavailable. Your message is still here." });
      }
    } finally {
      if (inFlight.current === controller) inFlight.current = null;
    }
  }

  function useExample() {
    lastInsert.current = null;
    changeText(tool.example);
    editor.current?.focus();
  }

  return (
    <section className="search-section writing-tool" aria-labelledby="tool-title">
      <h1 id="tool-title">{tool.title[0]} <em>{tool.title[1]}</em></h1>
      <p className="intro">{tool.description}</p>
      <div className="writing-grid">
        <form className="draft-form" onSubmit={(event) => { event.preventDefault(); void analyze(); }}>
          <div className="message-label">
            <label htmlFor="message">Message</label>
            <span title="The API limit is 1,000 UTF-16 units. Some emoji use more than one.">{text.length.toLocaleString("en")} / 1,000 units</span>
          </div>
          <textarea id="message" ref={editor} value={text} rows={5} dir="auto" autoComplete="off"
            enterKeyHint="send" aria-invalid={overLimit || undefined}
            aria-describedby={overLimit ? "draft-length-error draft-keys" : "draft-keys"}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }}
            placeholder="Type or paste your message…" onChange={handleDraftInput} />
          <div className="draft-tools">
            <div className="draft-input-actions">
              <EmojiInsert onPick={insertAtSelection} />
              <button type="button" className="paste-action" onClick={pasteDraft}>
                <ClipboardPaste size={16} aria-hidden="true" /> Paste
              </button>
            </div>
            <span id="draft-keys">Enter to send · Shift+Enter for a new line</span>
          </div>
          <p className="paste-notice" role="status">{pasteNotice}</p>
          {overLimit && <p role="alert" id="draft-length-error">Your full message is here. Shorten it to 1,000 units to send. Some emoji count as more than one.</p>}
          <div className="tool-options">
            {mode === "composer" ? <>
              <Choice label="Style" options={["professional", "casual", "friendly", "playful"]} value={style}
                onChange={(value) => { invalidate(); setStyle(value); }} />
              <Choice label="Density" options={["minimal", "moderate", "expressive"]} value={density}
                onChange={(value) => { invalidate(); setDensity(value); }} />
            </> : (
              <Choice label="Audience" options={["colleague", "manager", "client", "friend"]} value={audience}
                onChange={(value) => { invalidate(); setAudience(value); }} />
            )}
            <label className="tool-choice">
              <span>Response language</span>
              <select value={language} onChange={(event) => { invalidate(); setLanguage(event.currentTarget.value); }}>
                <option value="en">English</option>
                <option value="ru">Russian</option>
              </select>
            </label>
          </div>
          <Button type="submit" disabled={overLimit || !text.trim() || request.kind === "loading"}>
            {tool.action}{request.kind === "loading"
              ? <LoaderCircle size={16} className="spin" aria-hidden="true" />
              : <ArrowRight size={16} aria-hidden="true" />}
          </Button>
          <p className="submission-note">When AI is enabled, your message is sent to Cloudflare Workers AI.</p>
        </form>
        <div className="tool-output" ref={output} tabIndex={-1} role="group" aria-label="Analysis output" aria-busy={request.kind === "loading"}>
          <p className="sr-only" role="status">{request.kind === "ready" ? "Analysis ready." : ""}</p>
          {request.kind === "idle" && <div className="tool-example">
            <h2>Try a message</h2>
            <blockquote>{tool.example}</blockquote>
            <Button type="button" variant="outline" onClick={useExample}>Use example</Button>
          </div>}
          {request.kind === "loading" && <p className="feedback" role="status">
            <LoaderCircle className="spin" aria-hidden="true" />Analyzing your message…
          </p>}
          {request.kind === "failed" && <div className="tool-error" role="alert">
            <p>{request.message}</p><Button type="button" variant="outline" onClick={analyze}>Try again</Button>
          </div>}
          {request.kind === "ready" && <AnalysisResult data={request.data} language={language} audience={audience} />}
        </div>
      </div>
    </section>
  );
}
