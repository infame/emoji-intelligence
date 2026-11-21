import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "./components/ui/button";
import "./clipboard.css";

function copySelection(value: string): boolean {
  const active = document.activeElement;
  const selection = window.getSelection();
  const ranges = Array.from({ length: selection?.rangeCount ?? 0 }, (_, i) => selection!.getRangeAt(i).cloneRange());
  const field = document.createElement("textarea");
  field.className = "clipboard-transfer";
  field.readOnly = true;
  field.value = value;
  document.body.append(field);
  try {
    field.focus({ preventScroll: true });
    field.select();
    return document.execCommand("copy");
  } finally {
    field.remove();
    if (active instanceof HTMLElement) active.focus({ preventScroll: true });
    if (selection && ranges.length) {
      selection.removeAllRanges();
      ranges.forEach(range => selection.addRange(range));
    }
  }
}

// A browser permission prompt can outlive the action or the current screen.
let latestCopy: symbol | undefined;

type CopyProps = { value: string; label: string; text?: string };

function ClipboardAction({ value, label, text = "Copy" }: CopyProps) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  const manual = useRef<HTMLTextAreaElement>(null);
  const hint = useId();
  const attempt = useRef<symbol | undefined>(undefined);
  useLayoutEffect(() => () => { attempt.current = undefined; }, []);
  useLayoutEffect(() => {
    if (state === "manual") {
      manual.current?.focus();
      manual.current?.select();
    }
  }, [state]);
  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState("idle"), 1800);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    const ticket = Symbol();
    latestCopy = attempt.current = ticket;
    const active = document.activeElement;
    const current = () => latestCopy === ticket && attempt.current === ticket;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(value);
      if (current()) setState("copied");
    } catch {
      if (!current() || document.activeElement !== active) return;
      try {
        if (copySelection(value)) {
          setState("copied");
          return;
        }
      } catch {
        // The browser can also deny a copy initiated from a text selection.
      }
      setState("manual");
      manual.current?.focus();
      manual.current?.select();
    }
  }

  return <div className="clipboard-action">
    <Button type="button" variant="ghost" aria-label={label} onClick={copy}>
      {state === "copied" ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
      {state === "copied" ? "Copied" : text}
    </Button>
    <span role="status" className="sr-only">{state === "copied" ? "Copied to clipboard." : ""}</span>
    {state === "manual" && <div className="clipboard-manual">
      <label htmlFor={hint}>Use your device’s Copy command.</label>
      <textarea id={hint} ref={manual} readOnly value={value} dir="auto"
        onFocus={event => event.currentTarget.select()} rows={2} />
    </div>}
  </div>;
}

export function CopyButton(props: CopyProps) {
  return <ClipboardAction key={props.value} {...props} />;
}
