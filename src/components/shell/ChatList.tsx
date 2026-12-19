"use client";
/**
 * Saved chats in the sidebar (and the phone menu): a new-chat button, search,
 * chats grouped by when they were last used, and rename / pin / delete.
 */
import { Ellipsis, Pencil, Pin, PinOff, Plus, Search, Trash2 } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { chatIndexStore, deleteChat, groupChats, newChat, openChat, renameChat, searchChats, togglePin, useChatBusy, type ChatInfo } from "@/lib/client/chats";
import { useStore } from "@/lib/client/store";

const BUSY_HINT = "Wait for the answer to finish, or press Stop";

export function ChatList({ onNavigate }: { onNavigate?: () => void }) {
  const index = useStore(chatIndexStore);
  const busy = useChatBusy();
  const path = usePathname();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const onChat = path === "/chat";

  // Ctrl/⌘ K jumps to chat search (the visible list: sidebar or phone menu).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && searchRef.current?.offsetParent) {
        e.preventDefault();
        searchRef.current.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (action: () => void) => {
    action();
    if (!onChat) router.push("/chat");
    onNavigate?.();
  };

  const found = searchChats(index.list, query);
  const groups = groupChats(found);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <button
        type="button"
        disabled={busy}
        title={busy ? BUSY_HINT : undefined}
        onClick={() => go(newChat)}
        className="mt-5 inline-flex h-9 items-center gap-2 rounded-lg border-theme bg-surface px-2.5 text-sm font-medium shadow-theme-sm transition hover:border-line-strong hover:bg-surface-2 disabled:opacity-50"
      >
        <Plus className="size-4 text-accent" aria-hidden="true" />
        New chat
      </button>

      {index.list.length > 0 && (
        <label className="relative mt-3 block">
          <span className="sr-only">Search chats</span>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats"
            className="peer h-8 w-full rounded-lg border-theme bg-bg pl-8 pr-10 text-[13px] outline-none transition placeholder:text-muted hover:border-line-strong focus:border-accent/60"
          />
          <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border-theme px-1 font-mono text-[10px] text-muted md:block peer-focus:hidden" aria-hidden="true">
            {typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K"}
          </kbd>
        </label>
      )}

      <nav aria-label="Saved chats" className="-mx-1 mt-2 min-h-0 flex-1 overflow-y-auto px-1 pb-2 [scrollbar-width:thin]">
        {index.list.length === 0 ? (
          <p className="px-2.5 pt-2 text-xs leading-relaxed text-muted">Your chats are saved here, so you can come back to them any time.</p>
        ) : groups.length === 0 ? (
          <p className="px-2.5 pt-2 text-xs text-muted">No chats match &ldquo;{query}&rdquo;.</p>
        ) : (
          groups.map((g) => (
            <section key={g.label} className="mt-3 first:mt-1">
              <h3 className="px-2.5 pb-1 font-sans text-[11px] font-semibold uppercase tracking-wider text-muted">{g.label}</h3>
              <ul className="flex flex-col gap-px">
                {g.chats.map((c) => (
                  <ChatRow key={c.id} chat={c} active={onChat && index.current === c.id} busy={busy} onOpen={() => go(() => openChat(c.id))} />
                ))}
              </ul>
            </section>
          ))
        )}
      </nav>
    </div>
  );
}

function ChatRow({ chat, active, busy, onOpen }: { chat: ChatInfo; active: boolean; busy: boolean; onOpen: () => void }) {
  const [menu, setMenu] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(chat.title);
  const rootRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setMenu(false);
        setConfirmDelete(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(false);
        setConfirmDelete(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  if (renaming) {
    return (
      <li ref={rootRef}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            renameChat(chat.id, draft);
            setRenaming(false);
          }}
        >
          <input
            autoFocus
            value={draft}
            maxLength={120}
            aria-label="Chat name"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              renameChat(chat.id, draft);
              setRenaming(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setDraft(chat.title);
                setRenaming(false);
              }
            }}
            className="h-8 w-full rounded-lg border border-accent/60 bg-bg px-2.5 text-[13px] outline-none shadow-glow"
          />
        </form>
      </li>
    );
  }

  return (
    <li ref={rootRef} className="group">
      <div className="relative">
        <button
          type="button"
          onClick={onOpen}
          disabled={busy && !active}
          title={busy && !active ? BUSY_HINT : chat.title}
          aria-current={active ? "page" : undefined}
          className={`relative flex h-8 w-full items-center gap-1.5 rounded-lg pl-2.5 pr-8 text-left text-[13px] transition disabled:opacity-50 ${
            active
              ? "bg-surface-2 font-medium text-text before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-brand"
              : "text-muted enabled:hover:bg-surface-2/70 enabled:hover:text-text"
          }`}
        >
          {chat.pinned && <Pin className="size-3 shrink-0 text-accent" aria-label="Pinned" />}
          <span className="truncate">{chat.title}</span>
        </button>
        <button
          type="button"
          aria-label={`Options for ${chat.title}`}
          aria-haspopup="menu"
          aria-expanded={menu}
          onClick={() => setMenu((m) => !m)}
          className={`absolute right-1 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted transition hover:bg-surface hover:text-text focus-visible:opacity-100 ${
            menu || active ? "opacity-100" : "opacity-100 md:opacity-0 md:group-hover:opacity-100"
          }`}
        >
          <Ellipsis className="size-4" aria-hidden="true" />
        </button>
      </div>

      {menu && (
        <div role="menu" className="animate-fade mx-1 mb-1 mt-0.5 rounded-lg border-theme bg-surface p-1 text-[13px] shadow-theme">
          {confirmDelete ? (
            <div className="p-2">
              <p className="text-xs leading-relaxed">Delete &ldquo;{chat.title}&rdquo;? This can&apos;t be undone.</p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  role="menuitem"
                  disabled={busy && active}
                  onClick={() => {
                    deleteChat(chat.id);
                    setMenu(false);
                  }}
                  className="rounded-md bg-danger px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50"
                >
                  Delete
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-md px-2 py-1 text-xs text-muted hover:text-text">
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <>
              <MenuItem
                icon={<Pencil className="size-3.5" aria-hidden="true" />}
                onClick={() => {
                  setMenu(false);
                  setDraft(chat.title);
                  setRenaming(true);
                }}
              >
                Rename
              </MenuItem>
              <MenuItem
                icon={chat.pinned ? <PinOff className="size-3.5" aria-hidden="true" /> : <Pin className="size-3.5" aria-hidden="true" />}
                onClick={() => {
                  togglePin(chat.id);
                  setMenu(false);
                }}
              >
                {chat.pinned ? "Unpin" : "Pin to top"}
              </MenuItem>
              <MenuItem danger icon={<Trash2 className="size-3.5" aria-hidden="true" />} onClick={() => setConfirmDelete(true)}>
                Delete
              </MenuItem>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function MenuItem({ children, onClick, danger, icon }: { children: React.ReactNode; onClick: () => void; danger?: boolean; icon: React.ReactNode }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left transition hover:bg-surface-2 ${danger ? "text-danger" : ""}`}
    >
      <span className={danger ? "" : "text-muted"}>{icon}</span>
      {children}
    </button>
  );
}
