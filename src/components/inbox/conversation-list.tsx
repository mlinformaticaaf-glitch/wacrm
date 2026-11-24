"use client";

import { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  CONVERSATION_SELECT,
  matchesContactFilters,
  normalizeConversations,
} from "@/lib/inbox/conversations";
import { cn } from "@/lib/utils";
import type {
  AccountMember,
  Conversation,
  ConversationPriority,
  ConversationStatus,
  OperationalConversationStatus,
  SlaState,
  Sector,
  Tag,
} from "@/types";
import { Search, ChevronDown, X, UsersRound, Flag, Clock } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useAuth } from "@/hooks/use-auth";
import { prioritizeConversations, type InboxFilter } from '@/lib/inbox/priority';
import { getConversationSlaState } from '@/lib/inbox/sla';

interface ConversationListProps {
  activeConversationId: string | null;
  onSelect: (conversation: Conversation) => void;
  viewMode: "list" | "kanban";
  onViewModeChange: (viewMode: "list" | "kanban") => void;
  conversations: Conversation[];
  onConversationsLoaded: (conversations: Conversation[]) => void;
  /**
   * Increment to force the fetch effect below to refire. The parent
   * bumps this on realtime reconnect / tab visibility → visible so the
   * list catches up on any events sent while the WS was disconnected
   * or the tab was throttled. Optional so existing callers keep working.
   */
  resyncToken?: number;
}

const STATUS_COLORS: Record<ConversationStatus, string> = {
  open: "bg-primary",
  pending: "bg-amber-500",
  closed: "bg-muted-foreground",
};



const STATUS_LABELS = { pending: 'filterPending', open: 'filterOpen', closed: 'filterClosed' } as const;
const BOARD_STATUSES: ConversationStatus[] = ["pending", "open", "closed"];

export function ConversationList({
  activeConversationId,
  onSelect,
  viewMode,
  onViewModeChange,
  conversations,
  onConversationsLoaded,
  resyncToken = 0,
}: ConversationListProps) {
  const t = useTranslations("Inbox.conversationList");
  const tOps = useTranslations("Inbox.operations");
  const { user } = useAuth();
  
  const FILTER_OPTIONS: { label: string; value: InboxFilter }[] = useMemo(() => [
    { label: t("filterActive"), value: "active" },
    { label: t("filterAll"), value: "all" },
    { label: t("filterUnread"), value: "unread" },
    { label: t("filterMine"), value: "mine" },
    { label: t("filterUnassigned"), value: "unassigned" },
    { label: t("filterSlaRisk"), value: "sla-risk" },
    { label: t("filterOverdue"), value: "overdue" },
    { label: t("filterWaitingCustomer"), value: "waiting-customer" },
    { label: t("filterNoNextAction"), value: "no-next-action" },
    { label: t("filterOpen"), value: "open" },
    { label: t("filterPending"), value: "pending" },
    { label: t("filterClosed"), value: "closed" },
  ], [t]);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<InboxFilter>("active");
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(0);
  // Contact-based filters (issue #272). Tags use OR logic (a conversation
  // matches if its contact carries any selected tag), consistent with
  // Broadcast audience filtering. Company is an exact match on the field.
  const [tags, setTags] = useState<Tag[]>([]);
  const [sectors, setSectors] = useState<Sector[]>([]);
  const [members, setMembers] = useState<AccountMember[]>([]);
  const [selectedSectorId, setSelectedSectorId] = useState<string | null>(null);
  const [selectedOperationalStatus, setSelectedOperationalStatus] =
    useState<OperationalConversationStatus | "all">("all");
  const [selectedPriority, setSelectedPriority] =
    useState<ConversationPriority | "all">("all");
  const [selectedSlaState, setSelectedSlaState] = useState<SlaState | "all">("all");
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [selectedCompany, setSelectedCompany] = useState<string | null>(null);
  const conversationListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const initialTimer = setTimeout(() => setNow(Date.now()), 0);
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(timer);
    };
  }, []);

  // Keep the latest callback in a ref so the fetch effect below can
  // have a stable, empty-dep identity. Previously the fetch useCallback
  // depended on `onConversationsLoaded`, which depends on the parent's
  // `deepLinkConvId` — so every URL change (including one the parent
  // triggered via router.replace after a click) caused a fresh
  // conversations fetch. That extra refetch was the trigger for the
  // deep-link auto-select running a second time and wiping the active
  // thread's messages.
  // Mutation lives in an effect (not render) per React 19's refs rule;
  // the fetch runs once on mount so it's fine to read the slightly
  // older value — the very next render updates the ref for any
  // subsequent async completion.
  const onConversationsLoadedRef = useRef(onConversationsLoaded);
  useEffect(() => {
    onConversationsLoadedRef.current = onConversationsLoaded;
  });

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;

    (async () => {
      const { data, error } = await supabase
        .from("conversations")
        .select(CONVERSATION_SELECT)
        .order("last_message_at", { ascending: false });

      if (cancelled) return;

      if (error) {
        // Supabase errors have non-enumerable properties — log fields explicitly
        console.error("Failed to fetch conversations:", {
          message: error.message,
          details: error.details,
          hint: error.hint,
          code: error.code,
        });
        setLoading(false);
        return;
      }

      onConversationsLoadedRef.current(normalizeConversations(data ?? []));
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
    // `resyncToken` is included so the parent can force a refetch when
    // the realtime channel reconnects or the tab regains focus — catches
    // up on any events sent while the WS was disconnected or throttled.
  }, [resyncToken]);

  // Tag definitions for the filter picker — loaded once so labels/colours
  // stay stable regardless of which conversations happen to be loaded.
  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    (async () => {
      const { data } = await supabase.from("tags").select("*").order("name");
      if (!cancelled && data) setTags(data as Tag[]);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/sectors', { cache: 'no-store' })
      .then(async (response) => response.ok ? response.json() : { sectors: [] })
      .then((payload) => {
        if (!cancelled) setSectors((payload.sectors ?? []).filter((sector: Sector) => sector.is_active));
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/account/members', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Failed to load account members');
        return response.json();
      })
      .then((payload: { members?: AccountMember[] }) => {
        if (!cancelled) setMembers(payload.members ?? []);
      })
      .catch((error: unknown) => {
        console.error('Failed to load Inbox assignees:', error);
      });
    return () => { cancelled = true; };
  }, []);

  // Company options are derived from the loaded conversations — there's no
  // separate companies table, and only companies with a live conversation
  // are worth offering as an inbox filter.
  const companies = useMemo(() => {
    const set = new Set<string>();
    for (const c of conversations) {
      const co = c.contact?.company?.trim();
      if (co) set.add(co);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [conversations]);

  const tagsById = useMemo(() => {
    const m = new Map<string, Tag>();
    for (const t of tags) m.set(t.id, t);
    return m;
  }, [tags]);

  const membersById = useMemo(
    () => new Map(members.map((member) => [member.user_id, member])),
    [members],
  );

  const filtered = useMemo(() => {
    let result = prioritizeConversations(conversations, filter, user?.id, now);

    if (selectedSectorId !== null) {
      result = result.filter((c) => c.sector_id === selectedSectorId);
    }
    if (selectedOperationalStatus !== "all") {
      result = result.filter((c) => c.operational_status === selectedOperationalStatus);
    }
    if (selectedPriority !== "all") {
      result = result.filter((c) => (c.priority ?? "normal") === selectedPriority);
    }
    if (selectedSlaState !== "all") {
      result = result.filter((c) => getConversationSlaState(c, now) === selectedSlaState);
    }

    // Contact-based filters (tags via OR logic, exact company match).
    if (selectedTagIds.length > 0 || selectedCompany !== null) {
      result = result.filter((c) =>
        matchesContactFilters(c, {
          tagIds: selectedTagIds,
          company: selectedCompany,
        })
      );
    }

    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter((c) => {
        const name = c.contact?.name?.toLowerCase() ?? "";
        const phone = c.contact?.phone?.toLowerCase() ?? "";
        const lastMsg = c.last_message_text?.toLowerCase() ?? "";
        return name.includes(q) || phone.includes(q) || lastMsg.includes(q);
      });
    }

    return result;
  }, [
    conversations,
    filter,
    search,
    selectedTagIds,
    selectedCompany,
    selectedSectorId,
    selectedOperationalStatus,
    selectedPriority,
    selectedSlaState,
    user?.id,
    now,
  ]);

  const conversationsByStatus = useMemo(() => {
    const groups: Record<ConversationStatus, Conversation[]> = {
      pending: [],
      open: [],
      closed: [],
    };

    for (const conversation of filtered) {
      groups[conversation.status].push(conversation);
    }

    return groups;
  }, [filtered]);

  useLayoutEffect(() => {
    if (!activeConversationId) return;

    const activeItem = Array.from(
      conversationListRef.current?.querySelectorAll<HTMLButtonElement>("[data-conversation-id]") ?? []
    ).find((item) => item.dataset.conversationId === activeConversationId);

    activeItem?.scrollIntoView({ block: "nearest" });
  }, [activeConversationId, filtered, viewMode]);

  const toggleTag = useCallback((id: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]
    );
  }, []);

  const clearContactFilters = useCallback(() => {
    setSelectedTagIds([]);
    setSelectedCompany(null);
    setSelectedSectorId(null);
    setSelectedOperationalStatus("all");
    setSelectedPriority("all");
    setSelectedSlaState("all");
  }, []);

  const hasExtraFilters =
    selectedTagIds.length > 0 ||
    selectedCompany !== null ||
    selectedSectorId !== null ||
    selectedOperationalStatus !== "all" ||
    selectedPriority !== "all" ||
    selectedSlaState !== "all";

  const handleSearchChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setSearch(e.target.value);
    },
    []
  );

  const handleSelect = useCallback(
    (conv: Conversation) => {
      onSelect(conv);
    },
    [onSelect]
  );

  const activeFilter = FILTER_OPTIONS.find((o) => o.value === filter);

  return (
    // w-full on mobile so the list occupies the whole viewport when it's
    // the single pane showing; fixed 320px on desktop where it shares the
    // row with the thread + contact sidebar.
    <div
      className={cn(
        "flex h-full w-full min-w-0 flex-col border-r border-border bg-card",
        viewMode === "kanban" ? "lg:flex-1" : "lg:w-80"
      )}
    >
      {/* Search + Filter */}
      <div className="space-y-2 border-b border-border p-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={handleSearchChange}
            placeholder={t("searchPlaceholder")}
            className="border-border bg-muted pl-9 text-sm text-foreground placeholder-muted-foreground focus:border-primary/50"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger className="inline-flex items-center justify-center h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground rounded-md hover:bg-muted">
                {activeFilter?.label ?? t("filterAll")}
                <ChevronDown className="h-3 w-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="border-border bg-popover"
            >
              {FILTER_OPTIONS.map((opt) => (
                <DropdownMenuItem
                  key={opt.value}
                  onClick={() => setFilter(opt.value)}
                  className={cn(
                    "text-sm",
                    filter === opt.value
                      ? "text-primary"
                      : "text-popover-foreground"
                  )}
                >
                  {opt.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(
                "inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs hover:bg-muted",
                selectedSlaState !== "all" ? "text-primary" : "text-muted-foreground",
              )}
            >
              {selectedSlaState === "all" ? t("filterSla") : tOps(`sla${selectedSlaState.charAt(0).toUpperCase()}${selectedSlaState.slice(1)}`)}
              <ChevronDown className="size-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="border-border bg-popover">
              <DropdownMenuItem onClick={() => setSelectedSlaState("all")}>
                {tOps("allSlaStatuses")}
              </DropdownMenuItem>
              {(["normal", "warning", "breached", "paused"] as const).map((state) => (
                <DropdownMenuItem key={state} onClick={() => setSelectedSlaState(state)}>
                  {tOps(`sla${state.charAt(0).toUpperCase()}${state.slice(1)}`)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {sectors.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  "inline-flex h-7 max-w-40 items-center gap-1 rounded-md px-2 text-xs hover:bg-muted",
                  selectedSectorId ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <UsersRound className="size-3" />
                <span className="truncate">
                  {selectedSectorId
                    ? sectors.find((sector) => sector.id === selectedSectorId)?.name
                    : 'Setores'}
                </span>
                <ChevronDown className="size-3 shrink-0" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-64 w-56 border-border bg-popover">
                <DropdownMenuItem onClick={() => setSelectedSectorId(null)} className={!selectedSectorId ? 'text-primary' : ''}>
                  Todos os setores
                </DropdownMenuItem>
                {sectors.map((sector) => (
                  <DropdownMenuItem
                    key={sector.id}
                    onClick={() => setSelectedSectorId(sector.id)}
                    className={selectedSectorId === sector.id ? 'text-primary' : ''}
                  >
                    <span className="mr-2 size-2 rounded-full" style={{ backgroundColor: sector.color }} />
                    <span className="truncate">{sector.name}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(
                "inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs hover:bg-muted",
                selectedOperationalStatus !== "all" ? "text-primary" : "text-muted-foreground",
              )}
            >
              {selectedOperationalStatus === "all"
                ? tOps("status")
                : tOps(`status${selectedOperationalStatus.replace(/(^|_)(\w)/g, (_, _separator: string, letter: string) => letter.toUpperCase())}`)}
              <ChevronDown className="size-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="border-border bg-popover">
              <DropdownMenuItem onClick={() => setSelectedOperationalStatus("all")}>
                {tOps("allStatuses")}
              </DropdownMenuItem>
              {([
                "pending",
                "open",
                "waiting_customer",
                "waiting_internal",
                "scheduled",
                "resolved",
                "closed",
              ] as const).map((status) => (
                <DropdownMenuItem
                  key={status}
                  onClick={() => setSelectedOperationalStatus(status)}
                >
                  {tOps(`status${status.replace(/(^|_)(\w)/g, (_, _separator: string, letter: string) => letter.toUpperCase())}`)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(
                "inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs hover:bg-muted",
                selectedPriority !== "all" ? "text-primary" : "text-muted-foreground",
              )}
            >
              {selectedPriority === "all"
                ? tOps("priority")
                : tOps(`priority${selectedPriority.charAt(0).toUpperCase()}${selectedPriority.slice(1)}`)}
              <ChevronDown className="size-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="border-border bg-popover">
              <DropdownMenuItem onClick={() => setSelectedPriority("all")}>
                {tOps("allPriorities")}
              </DropdownMenuItem>
              {(["low", "normal", "high", "urgent"] as const).map((priority) => (
                <DropdownMenuItem
                  key={priority}
                  onClick={() => setSelectedPriority(priority)}
                >
                  {tOps(`priority${priority.charAt(0).toUpperCase()}${priority.slice(1)}`)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {tags.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  "inline-flex items-center justify-center h-7 gap-1 px-2 text-xs rounded-md hover:bg-muted",
                  selectedTagIds.length > 0
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {t("tags")}
                {selectedTagIds.length > 0 && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                    {selectedTagIds.length}
                  </span>
                )}
                <ChevronDown className="h-3 w-3" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="max-h-64 w-56 border-border bg-popover"
              >
                {tags.map((t) => (
                  <DropdownMenuCheckboxItem
                    key={t.id}
                    checked={selectedTagIds.includes(t.id)}
                    onCheckedChange={() => toggleTag(t.id)}
                    className="text-sm text-popover-foreground"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: t.color }}
                      />
                      <span className="truncate">{t.name}</span>
                    </span>
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {companies.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  "inline-flex max-w-40 items-center justify-center h-7 gap-1 px-2 text-xs rounded-md hover:bg-muted",
                  selectedCompany
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span className="truncate">{selectedCompany ?? t("company")}</span>
                <ChevronDown className="h-3 w-3 shrink-0" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="max-h-64 w-56 border-border bg-popover"
              >
                <DropdownMenuItem
                  onClick={() => setSelectedCompany(null)}
                  className={cn(
                    "text-sm",
                    selectedCompany === null
                      ? "text-primary"
                      : "text-popover-foreground"
                  )}
                >
                  {t("allCompanies")}
                </DropdownMenuItem>
                {companies.map((co) => (
                  <DropdownMenuItem
                    key={co}
                    onClick={() => setSelectedCompany(co)}
                    className={cn(
                      "text-sm",
                      selectedCompany === co
                        ? "text-primary"
                        : "text-popover-foreground"
                    )}
                  >
                    <span className="truncate">{co}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          <div
            role="group"
            aria-label={t("viewMode")}
            className="ml-auto flex shrink-0 items-center rounded-md border border-border p-0.5"
          >
            <button
              type="button"
              aria-pressed={viewMode === "list"}
              onClick={() => onViewModeChange("list")}
              className={cn(
                "rounded px-2 py-1 text-xs",
                viewMode === "list"
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t("listView")}
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "kanban"}
              onClick={() => onViewModeChange("kanban")}
              className={cn(
                "rounded px-2 py-1 text-xs",
                viewMode === "kanban"
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t("kanbanView")}
            </button>
          </div>
        </div>

        {hasExtraFilters && (
          <div className="flex flex-wrap items-center gap-1">
            {selectedSectorId && (
              <button
                onClick={() => setSelectedSectorId(null)}
                className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground hover:bg-muted/70"
              >
                {sectors.find((sector) => sector.id === selectedSectorId)?.name}
                <X className="size-3" />
              </button>
            )}
            {selectedOperationalStatus !== "all" && (
              <button
                onClick={() => setSelectedOperationalStatus("all")}
                className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground hover:bg-muted/70"
              >
                {tOps(`status${selectedOperationalStatus.replace(/(^|_)(\w)/g, (_, _separator: string, letter: string) => letter.toUpperCase())}`)}
                <X className="size-3" />
              </button>
            )}
            {selectedPriority !== "all" && (
              <button
                onClick={() => setSelectedPriority("all")}
                className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground hover:bg-muted/70"
              >
                {tOps(`priority${selectedPriority.charAt(0).toUpperCase()}${selectedPriority.slice(1)}`)}
                <X className="size-3" />
              </button>
            )}
            {selectedSlaState !== "all" && (
              <button
                onClick={() => setSelectedSlaState("all")}
                className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground hover:bg-muted/70"
              >
                {tOps(`sla${selectedSlaState.charAt(0).toUpperCase()}${selectedSlaState.slice(1)}`)}
                <X className="size-3" />
              </button>
            )}
            {selectedTagIds.map((id) => {
              const tag = tagsById.get(id);
              return (
                <button
                  key={id}
                  onClick={() => toggleTag(id)}
                  className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground hover:bg-muted/70"
                >
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: tag?.color ?? "var(--muted-foreground)" }}
                  />
                  <span className="max-w-24 truncate">{tag?.name ?? t("tags")}</span>
                  <X className="h-3 w-3" />
                </button>
              );
            })}
            {selectedCompany && (
              <button
                onClick={() => setSelectedCompany(null)}
                className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground hover:bg-muted/70"
              >
                <span className="max-w-24 truncate">{selectedCompany}</span>
                <X className="h-3 w-3" />
              </button>
            )}
            <button
              onClick={clearContactFilters}
              className="px-1 text-[11px] text-muted-foreground hover:text-foreground"
            >
              {t("clearAll")}
            </button>
          </div>
        )}
      </div>

      {/* Conversation Items.
          `min-h-0` is load-bearing: a flex child defaults to
          min-height:auto, so without it this ScrollArea grows to fit
          every conversation instead of shrinking to the remaining
          space — the list then overflows and gets clipped by the
          parent's overflow-hidden with no scrollbar (issue #229). */}
      {loading ? (
        <div className="flex min-h-0 flex-1 items-center justify-center py-12">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      ) : viewMode === "kanban" ? (
        <div
          ref={conversationListRef}
          className="min-h-0 flex-1 overflow-auto p-3"
        >
          <div className="grid h-full min-h-80 min-w-[42rem] grid-cols-3 gap-3">
            {BOARD_STATUSES.map((status) => {
              const statusConversations = conversationsByStatus[status];

              return (
                <section
                  key={status}
                  className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-muted/20"
                  aria-label={t(STATUS_LABELS[status])}
                >
                  <header className="flex shrink-0 items-center justify-between border-b border-border px-3 py-2">
                    <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                      <span className={cn("size-2 rounded-full", STATUS_COLORS[status])} />
                      {t(STATUS_LABELS[status])}
                    </span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {statusConversations.length}
                    </span>
                  </header>
                  <ScrollArea className="min-h-0 flex-1">
                    <div className="flex flex-col gap-2 p-2">
                      {statusConversations.length === 0 ? (
                        <p className="px-2 py-4 text-center text-xs text-muted-foreground">
                          {t("emptyStatus")}
                        </p>
                      ) : (
                        statusConversations.map((conv) => (
                          <ConversationItem
                            key={conv.id}
                            conversation={conv}
                            isActive={conv.id === activeConversationId}
                            onSelect={handleSelect}
                            t={t}
                            sector={sectors.find((sector) => sector.id === conv.sector_id)}
                            assignee={conv.assigned_agent_id ? membersById.get(conv.assigned_agent_id) : undefined}
                            tOps={tOps}
                            now={now}
                            layout="kanban"
                          />
                        ))
                      )}
                    </div>
                  </ScrollArea>
                </section>
              );
            })}
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="px-4 py-12 text-center">
          <p className="text-sm text-muted-foreground">{t("noConversations")}</p>
        </div>
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <div ref={conversationListRef} className="flex flex-col">
            {filtered.map((conv, index) => (
              <div key={conv.id}>
                {(index === 0 || filtered[index - 1].status !== conv.status) && (
                  <h3 className="flex items-center justify-between border-b border-border bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">
                    <span>{t(STATUS_LABELS[conv.status])}</span>
                    <span className="tabular-nums">{filtered.filter((item) => item.status === conv.status).length}</span>
                  </h3>
                )}
                <ConversationItem
                  conversation={conv}
                  isActive={conv.id === activeConversationId}
                  onSelect={handleSelect}
                  t={t}
                  sector={sectors.find((sector) => sector.id === conv.sector_id)}
                  assignee={conv.assigned_agent_id ? membersById.get(conv.assigned_agent_id) : undefined}
                  tOps={tOps}
                  now={now}
                />
              </div>
            ))}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}

interface ConversationItemProps {
  conversation: Conversation;
  isActive: boolean;
  onSelect: (conversation: Conversation) => void;
  t: ReturnType<typeof useTranslations>;
  tOps: ReturnType<typeof useTranslations>;
  sector?: Sector;
  assignee?: AccountMember;
  now: number;
  layout?: "list" | "kanban";
}

function ConversationItem({
  conversation,
  isActive,
  onSelect,
  t,
  tOps,
  sector,
  assignee,
  now,
  layout = "list",
}: ConversationItemProps) {
  const contact = conversation.contact;
  const displayName = contact?.name || contact?.phone || t("unknown");
  const initials = displayName.charAt(0).toUpperCase();

  const handleClick = useCallback(() => {
    onSelect(conversation);
  }, [onSelect, conversation]);

  const timeAgo = conversation.last_message_at
    ? formatDistanceToNow(new Date(conversation.last_message_at), {
        addSuffix: false,
      })
    : "";
  const slaState = getConversationSlaState(conversation, now);
  const priority = conversation.priority ?? "normal";
  const priorityColor = {
    low: "text-muted-foreground",
    normal: "text-foreground",
    high: "text-orange-400",
    urgent: "text-red-400",
  }[priority];
  const visibleTags = (contact?.tags ?? []).slice(0, 3);
  const extraTags = Math.max((contact?.tags?.length ?? 0) - visibleTags.length, 0);
  const overdueAction = !!conversation.next_action_at && Date.parse(conversation.next_action_at) < now;

  return (
    <button
      data-conversation-id={conversation.id}
      onClick={handleClick}
      className={cn(
        "flex w-full items-start gap-3 overflow-hidden text-left transition-colors",
        layout === "kanban"
          ? "rounded-md border border-border bg-card px-3 py-3 shadow-sm hover:border-primary/40 hover:bg-muted/50"
          : "px-3 py-3.5 hover:bg-muted/50",
        isActive &&
          (layout === "kanban"
            ? "border-primary bg-muted/70"
            : "border-l-2 border-primary bg-muted/70")
      )}
    >
      {/* Avatar */}
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium text-foreground">
        {contact?.avatar_url ? (
          <img
            src={contact.avatar_url}
            alt={displayName}
            className="h-10 w-10 rounded-full object-cover"
          />
        ) : (
          initials
        )}
      </div>

      {/* Content */}
      <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1">
        <span className="truncate text-sm font-medium leading-5 text-foreground">
          {displayName}
        </span>
        <span className="max-w-20 shrink-0 truncate text-right text-[10px] leading-5 text-muted-foreground tabular-nums">
          {timeAgo}
        </span>
        <p className="line-clamp-2 min-w-0 whitespace-normal break-words text-xs leading-4 text-muted-foreground sm:line-clamp-1">
          {conversation.last_message_text || t("noMessagesYet")}
        </p>
        <div className="flex shrink-0 items-start justify-end gap-1.5 pt-1">
          {conversation.unread_count > 0 && (
            <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
              {conversation.unread_count}
            </span>
          )}
          <span
            className={cn(
              "h-2 w-2 rounded-full",
              STATUS_COLORS[conversation.status]
            )}
            title={t(STATUS_LABELS[conversation.status])}
          />
        </div>
        <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-1.5">
          <span className={cn("inline-flex items-center gap-0.5 text-[10px]", priorityColor)} title={tOps("priority")}>
            <Flag className="size-3" />
            {tOps(`priority${priority.charAt(0).toUpperCase()}${priority.slice(1)}`)}
          </span>
          {assignee && (
            <span className="inline-flex size-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-[9px] font-medium text-foreground" title={assignee.full_name}>
              {assignee.avatar_url ? (
                <img src={assignee.avatar_url} alt="" className="size-full object-cover" />
              ) : (
                (assignee.full_name || "?").charAt(0).toUpperCase()
              )}
            </span>
          )}
          {sector && (
            <span className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
              <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: sector.color }} />
              <span className="truncate">{sector.name}</span>
            </span>
          )}
          {slaState && (
            <span
              className={cn(
                "rounded px-1.5 py-0.5 text-[10px]",
                slaState === "normal" && "bg-primary/10 text-primary",
                slaState === "warning" && "bg-amber-500/10 text-amber-400",
                slaState === "breached" && "bg-red-500/10 text-red-400",
                slaState === "paused" && "bg-muted text-muted-foreground",
              )}
            >
              {tOps(`sla${slaState.charAt(0).toUpperCase()}${slaState.slice(1)}`)}
            </span>
          )}
          {overdueAction && (
            <Clock className="size-3 text-red-400" aria-label={tOps("nextActionOverdue")} />
          )}
        </div>
        {visibleTags.length > 0 && (
          <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-1">
            {visibleTags.map((tag) => (
              <span
                key={tag.id}
                className="max-w-24 truncate rounded-full px-1.5 py-0.5 text-[9px]"
                style={{ backgroundColor: `${tag.color}20`, color: tag.color }}
              >
                {tag.name}
              </span>
            ))}
            {extraTags > 0 && (
              <span className="text-[9px] text-muted-foreground">+{extraTags}</span>
            )}
          </div>
        )}
      </div>
    </button>
  );
}
