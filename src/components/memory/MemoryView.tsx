"use client";
/** View, edit and clear what SynqAI remembers: notes about the user and the open chat's summary. */
import Link from "next/link";
import { useEffect, useState } from "react";
import { PageShell, Toggle, buttonPrimary, buttonSecondary, inputClass } from "@/components/ui";
import { chatIndexStore, chatStore, ensureLoaded, getSummary, setSummary, useOpenChat } from "@/lib/client/chats";
import { memoryStore, useStore } from "@/lib/client/store";
import { useNow } from "@/lib/client/use-now";
import { EMPTY_MEMORY, KEEP_RECENT, MAX_NOTES, type MemoryNote } from "@/lib/memory/memory";

const newId = () => crypto.randomUUID();
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" });

export function MemoryView() {
  const memory = useStore(memoryStore);
  const now = useNow();
  // The summary belongs to the chat that's open in the Chat page.
  const { id: chatId } = useOpenChat();
  useStore(chatStore); // re-read when that chat changes or finishes loading
  const index = useStore(chatIndexStore);
  const chatTitle = index.list.find((c) => c.id === chatId)?.title;
  const summary = getSummary(chatId);
  useEffect(() => {
    if (chatId) void ensureLoaded(chatId);
  }, [chatId]);
  const [draft, setDraft] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  const setNotes = (change: (notes: MemoryNote[]) => MemoryNote[]) => memoryStore.set((m) => ({ ...m, notes: change(m.notes) }));
  const addNote = () => {
    const text = draft.trim().slice(0, 200);
    if (!text || memory.notes.length >= MAX_NOTES) return;
    setNotes((n) => [...n, { id: newId(), text, source: "user", createdAt: Date.now() }]);
    setDraft("");
  };

  return (
    <PageShell>
      <h1 className="text-2xl font-semibold tracking-tight">Memory</h1>
      <p className="mt-2 text-sm text-muted">
        SynqAI keeps a short summary of long chats and a few notes about you, so whichever model answers next, on any provider, knows the
        context without being sent the whole chat again. It&apos;s saved privately to your account and sent only to the model that answers.
      </p>

      <div className="mt-6 flex items-center gap-4 rounded-theme border-theme bg-surface p-4 shadow-theme">
        <div className="flex-1">
          <p className="font-semibold">Use memory</p>
          <p className="text-xs text-muted">
            Off: every model gets the full chat (trimmed if too long), and nothing new is remembered.
          </p>
        </div>
        <Toggle checked={memory.enabled} onChange={(enabled) => memoryStore.set((m) => ({ ...m, enabled }))} label="Use memory" />
      </div>

      <section className={`mt-10 transition ${memory.enabled ? "" : "opacity-60"}`}>
        <h2 className="font-display text-xl font-semibold">Notes about you</h2>
        <p className="mt-1 text-sm text-muted">
          Lasting facts, like your job, your projects or how you like answers, used in every chat. Some are picked up from your chats (marked “Learned”); passwords,
          keys and contact details are never saved. {memory.notes.length} of {MAX_NOTES}.
        </p>
        <ul className="mt-4 space-y-2">
          {memory.notes.map((n) => (
            <NoteRow
              key={n.id}
              note={n}
              onSave={(text) => setNotes((all) => all.map((x) => (x.id === n.id ? { ...x, text, source: "user" } : x)))}
              onDelete={() => setNotes((all) => all.filter((x) => x.id !== n.id))}
            />
          ))}
          {memory.notes.length === 0 && <li className="text-sm text-muted">No notes yet.</li>}
        </ul>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addNote();
          }}
        >
          <label htmlFor="new-note" className="sr-only">
            New note
          </label>
          <input
            id="new-note"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={200}
            placeholder="e.g. I'm a web developer; keep answers short"
            className={inputClass}
 />
          <button type="submit" disabled={!draft.trim() || memory.notes.length >= MAX_NOTES} className={`${buttonPrimary} shrink-0`}>
            Add
          </button>
        </form>
      </section>

      <section className={`mt-10 transition ${memory.enabled ? "" : "opacity-60"}`}>
        <h2 className="font-display text-xl font-semibold">Summary of the open chat</h2>
        {chatTitle && <p className="mt-1 truncate text-sm text-muted">{chatTitle}</p>}
        {summary && chatId ? (
          <SummaryEditor
            key={summary.updatedAt}
            text={summary.text}
            meta={`Covers ${summary.messages} earlier messages · updated ${now ? timeFmt.format(summary.updatedAt) : ""}`}
            onSave={(text) => setSummary(chatId, (s) => (s ? { ...s, text, updatedAt: Date.now() } : s))}
            onClear={() => setSummary(chatId, () => null)}
          />
        ) : (
          <p className="mt-1 text-sm text-muted">
            No summary yet. Once a{" "}
            <Link href="/chat" className="underline underline-offset-4 hover:text-text">
              chat
            </Link>{" "}
            gets long, older messages are summarised here and the last {KEEP_RECENT} are always sent in full. Each saved chat keeps its own summary.
          </p>
        )}
      </section>

      <section className="mt-12 border-t-[length:var(--border-width)] border-grid pt-6">
        {confirmClear ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm">Delete all notes and the open chat&apos;s summary?</p>
            <button
              type="button"
              onClick={() => {
                memoryStore.set((m) => ({ ...EMPTY_MEMORY, enabled: m.enabled }));
                if (chatId && summary) setSummary(chatId, () => null);
                setConfirmClear(false);
              }}
              className={`${buttonSecondary} text-danger`}
            >
              Yes, clear memory
            </button>
            <button type="button" onClick={() => setConfirmClear(false)} className="text-sm text-muted hover:text-text">
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            disabled={memory.notes.length === 0 && !summary}
            className={`${buttonSecondary} text-danger`}
          >
            Clear all memory
          </button>
        )}
      </section>
    </PageShell>
  );
}

function NoteRow({ note, onSave, onDelete }: { note: MemoryNote; onSave: (text: string) => void; onDelete: () => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.text);

  if (editing) {
    return (
      <li>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) onSave(text.trim().slice(0, 200));
            setEditing(false);
          }}
        >
          <label htmlFor={`note-${note.id}`} className="sr-only">
            Edit note
          </label>
          <input id={`note-${note.id}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={200} autoFocus className={inputClass} />
 <button type="submit" className={`${buttonPrimary} shrink-0`}>
            Save
          </button>
          <button
            type="button"
            onClick={() => {
              setText(note.text);
              setEditing(false);
            }}
            className="shrink-0 text-sm text-muted hover:text-text"
          >
            Cancel
          </button>
        </form>
      </li>
    );
  }
  return (
    <li className="flex items-center gap-3 rounded-[calc(var(--radius)-4px)] border-theme bg-surface px-3 py-2 text-sm shadow-theme">
      <span className="min-w-0 flex-1">{note.text}</span>
      {note.source === "auto" && <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted">Learned</span>}
      <button type="button" onClick={() => setEditing(true)} className="shrink-0 text-xs text-muted hover:text-text">
        Edit
      </button>
      <button type="button" onClick={onDelete} aria-label={`Delete note: ${note.text}`} className="shrink-0 text-xs text-muted hover:text-danger">
        Delete
      </button>
    </li>
  );
}

function SummaryEditor({ text, meta, onSave, onClear }: { text: string; meta: string; onSave: (t: string) => void; onClear: () => void }) {
  const [value, setValue] = useState(text);
  const changed = value.trim() !== text.trim();
  return (
    <div className="mt-3">
      <label htmlFor="summary" className="sr-only">
        Chat summary
      </label>
      <textarea id="summary" value={value} onChange={(e) => setValue(e.target.value)} rows={7} className={`${inputClass} resize-y leading-relaxed`} />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <span className="text-xs text-muted">{meta}</span>
        <div className="flex-1" />
        {changed && (
          <button type="button" onClick={() => onSave(value.trim())} disabled={!value.trim()} className={buttonPrimary}>
 Save changes
          </button>
        )}
        <button type="button" onClick={onClear} className={buttonSecondary}>
 Clear summary
        </button>
      </div>
    </div>
  );
}
