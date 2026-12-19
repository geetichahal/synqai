"use client";
/**
 * Saved chats in the sidebar (and the phone menu): a new-chat button, search,
 * chats grouped by when they were last used, and rename / pin / delete.
 */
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
  const onChat = path === "/chat";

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
        className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg border-theme bg-surface px-2.5 text-sm font-medium transition hover:bg-surface-2 disabled:opacity-50"
      >
        <svg viewBox="0 0 20 20" className="size-4 text-accent" aria-hidden="true">
          <path d="M10 4v12M4 10h12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        New chat
      </button>

      {index.list.length > 0 && (
        <label className="relative mt-3 block">
          <span className="sr-only">Search chats</span>
          <svg viewBox="0 0 20 20" className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true">
            <path d="M9 15a6 6 0 100-12 6 6 0 000 12zM17 17l-3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats"
            className="h-8 w-full rounded-lg border-theme bg-bg pl-8 pr-2 text-[13px] outline-none transition placeholder:text-muted focus:border-accent/50"
          />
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
              <h3 className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">{g.label}</h3>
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
            className="h-8 w-full rounded-lg border-theme bg-bg px-2.5 text-[13px] outline-none focus:border-accent/60"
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
          className={`flex h-8 w-full items-center gap-1.5 rounded-lg pl-2.5 pr-8 text-left text-[13px] transition disabled:opacity-50 ${
            active ? "bg-surface-2 font-medium text-text" : "text-muted enabled:hover:bg-surface-2/70 enabled:hover:text-text"
          }`}
        >
          {chat.pinned && (
            <svg viewBox="0 0 20 20" className="size-3 shrink-0 text-accent" aria-label="Pinned">
              <path d="M7 3h6l-1 5 3 3H5l3-3zM10 11v6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
            </svg>
          )}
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
          <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true">
            <path d="M5 10h.01M10 10h.01M15 10h.01" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      {menu && (
        <div role="menu" className="mx-1 mb-1 mt-0.5 rounded-lg border-theme bg-bg p-1 text-[13px]">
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
                onClick={() => {
                  setMenu(false);
                  setDraft(chat.title);
                  setRenaming(true);
                }}
              >
                Rename
              </MenuItem>
              <MenuItem
                onClick={() => {
                  togglePin(chat.id);
                  setMenu(false);
                }}
              >
                {chat.pinned ? "Unpin" : "Pin to top"}
              </MenuItem>
              <MenuItem danger onClick={() => setConfirmDelete(true)}>
                Delete
              </MenuItem>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function MenuItem({ children, onClick, danger }: { children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`block w-full rounded-md px-2.5 py-1.5 text-left transition hover:bg-surface-2 ${danger ? "text-danger" : ""}`}
    >
      {children}
    </button>
  );
}
