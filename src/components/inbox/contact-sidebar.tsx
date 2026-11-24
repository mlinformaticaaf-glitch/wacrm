"use client";

import { useState, useEffect, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import type {
  Contact,
  Deal,
  ContactNote,
  Tag,
  Conversation,
  ConversationOperationalEvent,
  NextActionType,
  SlaState,
} from "@/types";
import {
  Phone,
  Mail,
  Copy,
  Check,
  Tag as TagIcon,
  DollarSign,
  StickyNote,
  Plus,
  Clock,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { format } from "date-fns";
import { useTranslations } from "next-intl";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getConversationSlaState, getSlaMinutesRemaining } from "@/lib/inbox/sla";
import { toast } from "sonner";

interface ContactSidebarProps {
  contact: Contact | null;
  conversation: Conversation | null;
  onOperationalChange: (conversationId: string, patch: Partial<Conversation>) => void;
}

interface OperationalTaskSummary {
  id: string;
  title: string;
  due_at: string;
  status: string;
  priority: string;
  description?: string | null;
  completed_at?: string | null;
}

interface ConversationTransferSummary {
  id: string;
  note: string | null;
  created_at: string;
  to_sector_id: string | null;
  to_agent_id: string | null;
}

interface ActivityMessage {
  id: string;
  sender_type: 'customer' | 'agent' | 'bot';
  content_type: string;
  content_text: string | null;
  created_at: string;
}

function toLocalDateTime(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

export function ContactSidebar({ contact, conversation, onOperationalChange }: ContactSidebarProps) {
  const tSidebar = useTranslations("Inbox.sidebar");
  const tThread = useTranslations("Inbox.messageThread");
  const tOps = useTranslations("Inbox.operations");

  const { accountId, canSendMessages } = useAuth();
  const [copied, setCopied] = useState(false);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [notes, setNotes] = useState<ContactNote[]>([]);
  const [tags, setTags] = useState<(Tag & { contact_tag_id: string })[]>([]);
  const [newNote, setNewNote] = useState("");
  const [addingNote, setAddingNote] = useState(false);
  const [events, setEvents] = useState<ConversationOperationalEvent[]>([]);
  const [tasks, setTasks] = useState<OperationalTaskSummary[]>([]);
  const [transfers, setTransfers] = useState<ConversationTransferSummary[]>([]);
  const [activityMessages, setActivityMessages] = useState<ActivityMessage[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityFailed, setActivityFailed] = useState(false);
  const [activityRefreshToken, setActivityRefreshToken] = useState(0);
  const [actionType, setActionType] = useState<NextActionType | "">("");
  const [actionAt, setActionAt] = useState("");
  const [actionDescription, setActionDescription] = useState("");
  const [savingAction, setSavingAction] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDueAt, setTaskDueAt] = useState("");
  const [savingTask, setSavingTask] = useState(false);
  const [now, setNow] = useState(0);
  const operationalConversationId = conversation?.id;
  const savedActionType = conversation?.next_action_type;
  const savedActionAt = conversation?.next_action_at;
  const savedActionDescription = conversation?.next_action_description;

  useEffect(() => {
    const initialTimer = setTimeout(() => setNow(Date.now()), 0);
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(timer);
    };
  }, []);

  const fetchContactData = useCallback(async () => {
    if (!contact) return;

    const supabase = createClient();

    // Fetch deals, notes, and tags in parallel
    const [dealsRes, notesRes, tagsRes] = await Promise.all([
      supabase
        .from("deals")
        .select("*, stage:pipeline_stages(*)")
        .eq("contact_id", contact.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("contact_notes")
        .select("*")
        .eq("contact_id", contact.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("contact_tags")
        .select("id, tag_id, tags(*)")
        .eq("contact_id", contact.id),
    ]);

    if (dealsRes.data) setDeals(dealsRes.data);
    if (notesRes.data) setNotes(notesRes.data);
    if (tagsRes.data) {
      const mapped = tagsRes.data
        .filter((ct: Record<string, unknown>) => ct.tags)
        .map((ct: Record<string, unknown>) => ({
          ...(ct.tags as Tag),
          contact_tag_id: ct.id as string,
        }));
      setTags(mapped);
    }
  }, [contact]);

  // Load on contact change. setContactData/setTags run inside async
  // Supabase callbacks, not synchronously in the effect body.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchContactData();
  }, [fetchContactData]);

  useEffect(() => {
    if (!operationalConversationId) {
      return;
    }

    let cancelled = false;
    // The form follows the selected conversation; operational data is fetched asynchronously below.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActionType(savedActionType ?? "");
    setActionAt(toLocalDateTime(savedActionAt));
    setActionDescription(savedActionDescription ?? "");
    setActivityLoading(true);
    setActivityFailed(false);
    fetch(`/api/conversations/${operationalConversationId}/operational`, { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Failed to load activity");
        return payload as {
          events: ConversationOperationalEvent[];
          tasks: OperationalTaskSummary[];
          transfers: ConversationTransferSummary[];
          messages: ActivityMessage[];
        };
      })
      .then((payload) => {
        if (cancelled) return;
        setEvents(payload.events ?? []);
        setTasks(payload.tasks ?? []);
        setTransfers(payload.transfers ?? []);
        setActivityMessages(payload.messages ?? []);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          console.error("Failed to load conversation operational data:", error);
          setEvents([]);
          setTasks([]);
          setTransfers([]);
          setActivityMessages([]);
          setActivityFailed(true);
        }
      })
      .finally(() => {
        if (!cancelled) setActivityLoading(false);
      });

    return () => { cancelled = true; };
  }, [
    operationalConversationId,
    savedActionAt,
    savedActionDescription,
    savedActionType,
    activityRefreshToken,
  ]);

  const handleCopyPhone = useCallback(async () => {
    if (!contact?.phone) return;
    await navigator.clipboard.writeText(contact.phone);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    // Dep is the whole `contact` object (not `contact?.phone`) so the
    // React Compiler's inference agrees with the manual dep list —
    // fixes the `preserve-manual-memoization` lint error.
  }, [contact]);

  const handleAddNote = useCallback(async () => {
    if (!contact || !newNote.trim()) return;
    if (!accountId) return;
    setAddingNote(true);

    const supabase = createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;

    const { data, error } = await supabase
      .from("contact_notes")
      .insert({
        contact_id: contact.id,
        account_id: accountId,
        user_id: user?.id,
        note_text: newNote.trim(),
      })
      .select()
      .single();

    if (!error && data) {
      setNotes((prev) => [data, ...prev]);
      setNewNote("");
    }
    setAddingNote(false);
  }, [contact, newNote, accountId]);

  const handleSaveNextAction = useCallback(async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!conversation || !actionType || !actionAt) {
      toast.error(tOps("nextActionRequired"));
      return;
    }

    setSavingAction(true);
    try {
      const response = await fetch(`/api/conversations/${conversation.id}/operational`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          next_action_type: actionType,
          next_action_at: new Date(actionAt).toISOString(),
          next_action_description: actionDescription.trim() || null,
        }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.conversation) {
        throw new Error(payload.error || "Failed to save next action");
      }
      onOperationalChange(conversation.id, payload.conversation);
      toast.success(tOps("saved"));
    } catch (error) {
      console.error("Failed to save next action:", error);
      toast.error(tOps("saveError"));
    } finally {
      setSavingAction(false);
    }
  }, [actionAt, actionDescription, actionType, conversation, onOperationalChange, tOps]);

  const handleCompleteNextAction = useCallback(async () => {
    if (!conversation) return;
    setSavingAction(true);
    try {
      const response = await fetch(`/api/conversations/${conversation.id}/operational`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ complete_next_action: true }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.conversation) {
        throw new Error(payload.error || "Failed to complete next action");
      }
      onOperationalChange(conversation.id, payload.conversation);
      setActionType("");
      setActionAt("");
      setActionDescription("");
      toast.success(tOps("saved"));
    } catch (error) {
      console.error("Failed to complete next action:", error);
      toast.error(tOps("saveError"));
    } finally {
      setSavingAction(false);
    }
  }, [conversation, onOperationalChange, tOps]);

  const handleCreateTask = useCallback(async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!conversation || !taskTitle.trim() || !taskDueAt) return;
    setSavingTask(true);
    try {
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contact_id: contact?.id ?? null,
          conversation_id: conversation.id,
          title: taskTitle.trim(),
          due_at: new Date(taskDueAt).toISOString(),
          priority: conversation.priority ?? "normal",
          assignee_user_id: conversation.assigned_agent_id ?? null,
        }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.task) {
        throw new Error(payload.error || "Failed to create task");
      }
      setTasks((previous) => [payload.task, ...previous]);
      setTaskTitle("");
      setTaskDueAt("");
      setActivityRefreshToken((previous) => previous + 1);
      toast.success(tOps("taskCreated"));
    } catch (error) {
      console.error("Failed to create conversation task:", error);
      toast.error(tOps("taskSaveError"));
    } finally {
      setSavingTask(false);
    }
  }, [contact, conversation, taskDueAt, taskTitle, tOps]);

  const handleCompleteTask = useCallback(async (taskId: string) => {
    setSavingTask(true);
    try {
      const response = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "completed" }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.task) {
        throw new Error(payload.error || "Failed to complete task");
      }
      setTasks((previous) =>
        previous.map((task) =>
          task.id === taskId
            ? { ...task, status: payload.task.status, completed_at: payload.task.completed_at }
            : task,
        ),
      );
      setActivityRefreshToken((previous) => previous + 1);
      toast.success(tOps("taskCompleted"));
    } catch (error) {
      console.error("Failed to complete conversation task:", error);
      toast.error(tOps("taskSaveError"));
    } finally {
      setSavingTask(false);
    }
  }, [tOps]);

  if (!contact) {
    return (
      <div className="flex h-full w-70 items-center justify-center border-l border-border bg-card">
        <p className="text-sm text-muted-foreground">{tThread("selectConversation")}</p>
      </div>
    );
  }

  const displayName = contact.name || contact.phone;
  const initials = displayName.charAt(0).toUpperCase();
  const eventLabels: Record<ConversationOperationalEvent["event_type"], string> = {
    created: "eventCreated",
    status_changed: "eventStatus",
    priority_changed: "eventPriority",
    owner_changed: "eventOwner",
    sector_changed: "eventSector",
    next_action_set: "eventNextAction",
    next_action_completed: "eventNextActionCompleted",
    sla_breached: "eventSlaBreached",
    task_created: "eventTaskCreated",
    task_completed: "eventTaskCompleted",
  };
  const actorLabels = {
    user: "actorUser",
    automation: "actorAutomation",
    ai: "actorAi",
    system: "actorSystem",
  };
  const activityTimeline = [
    ...events.map((event) => ({ kind: "event" as const, id: event.id, created_at: event.created_at, event })),
    ...transfers.map((transfer) => ({ kind: "transfer" as const, id: transfer.id, created_at: transfer.created_at, transfer })),
    ...activityMessages.map((message) => ({ kind: "message" as const, id: message.id, created_at: message.created_at, message })),
  ].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  return (
    <div className="flex h-full w-70 flex-col border-l border-border bg-card">
      <Tabs defaultValue="summary" className="flex min-h-0 flex-1 flex-col gap-0">
        <TabsList className="grid h-auto w-full grid-cols-4 rounded-none border-b border-border bg-card p-1">
          <TabsTrigger value="summary" className="px-1 text-[10px]">{tOps("tabSummary")}</TabsTrigger>
          <TabsTrigger value="service" className="px-1 text-[10px]">{tOps("tabService")}</TabsTrigger>
          <TabsTrigger value="related" className="px-1 text-[10px]">{tOps("tabRelated")}</TabsTrigger>
          <TabsTrigger value="activity" className="px-1 text-[10px]">{tOps("tabActivity")}</TabsTrigger>
        </TabsList>

        <TabsContent value="summary" className="min-h-0 flex-1">
        <ScrollArea className="h-full">
        <div className="p-4">
          {/* Contact Info */}
          <div className="flex flex-col items-center text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted text-lg font-semibold text-foreground">
              {contact.avatar_url ? (
                <img
                  src={contact.avatar_url}
                  alt={displayName}
                  className="h-16 w-16 rounded-full object-cover"
                />
              ) : (
                initials
              )}
            </div>
            <h3 className="mt-3 text-sm font-semibold text-foreground">
              {displayName}
            </h3>
            {contact.company && (
              <p className="text-xs text-muted-foreground">{contact.company}</p>
            )}
          </div>

          {/* Phone */}
          <div className="mt-4 space-y-2">
            <button
              onClick={handleCopyPhone}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted"
            >
              <Phone className="h-4 w-4 text-muted-foreground" />
              <span className="flex-1 text-left">{contact.phone}</span>
              {copied ? (
                <Check className="h-3 w-3 text-primary" />
              ) : (
                <Copy className="h-3 w-3 text-muted-foreground" />
              )}
            </button>

            {contact.email && (
              <div className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground">
                <Mail className="h-4 w-4 text-muted-foreground" />
                <span className="truncate">{contact.email}</span>
              </div>
            )}
          </div>

          {/* Divider */}
          <div className="my-4 border-t border-border" />

          {/* Tags */}
          <div>
            <div className="flex items-center gap-2 px-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <TagIcon className="h-3 w-3" />
              {tSidebar("tags")}
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {tags.length === 0 ? (
                <p className="px-1 text-xs text-muted-foreground">{tSidebar("noTags")}</p>
              ) : (
                tags.map((tag) => (
                  <span
                    key={tag.contact_tag_id}
                    className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                    style={{
                      backgroundColor: `${tag.color}20`,
                      color: tag.color,
                    }}
                  >
                    {tag.name}
                  </span>
                ))
              )}
            </div>
          </div>

          {/* Divider */}
          <div className="my-4 border-t border-border" />

          {/* Active Deals */}
          <div>
            <div className="flex items-center gap-2 px-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <DollarSign className="h-3 w-3" />
              {tSidebar("deals")}
            </div>
            <div className="mt-2 space-y-2">
              {deals.length === 0 ? (
                <p className="px-1 text-xs text-muted-foreground">{tSidebar("noDeals")}</p>
              ) : (
                deals.map((deal) => (
                  <div
                    key={deal.id}
                    className="rounded-lg bg-muted px-3 py-2"
                  >
                    <p className="text-sm font-medium text-foreground">
                      {deal.title}
                    </p>
                    <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        {deal.currency ?? "$"}
                        {deal.value.toLocaleString()}
                      </span>
                      {deal.stage && (
                        <span
                          className="rounded-full px-1.5 py-0.5 text-[10px]"
                          style={{
                            backgroundColor: `${deal.stage.color}20`,
                            color: deal.stage.color,
                          }}
                        >
                          {deal.stage.name}
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Divider */}
          <div className="my-4 border-t border-border" />

          {/* Notes */}
          <div>
            <div className="flex items-center gap-2 px-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <StickyNote className="h-3 w-3" />
              {tSidebar("notes")}
            </div>
            <div className="mt-2">
              <div className="flex gap-2">
                <textarea
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder={tSidebar("addNotePlaceholder")}
                  rows={2}
                  className="flex-1 resize-none rounded-lg border border-border bg-muted px-3 py-2 text-xs text-foreground placeholder-muted-foreground outline-none focus:border-primary/50"
                />
                <Button
                  size="sm"
                  className="h-auto bg-primary px-2 hover:bg-primary/90"
                  onClick={handleAddNote}
                  disabled={!newNote.trim() || addingNote}
                >
                  <Plus className="h-3 w-3" />
                </Button>
              </div>

              <div className="mt-2 space-y-2">
                {notes.map((note) => (
                  <div
                    key={note.id}
                    className="rounded-lg bg-muted px-3 py-2"
                  >
                    <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                      {note.note_text}
                    </p>
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {format(new Date(note.created_at), "MMM d, yyyy HH:mm")}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
        </ScrollArea>
        </TabsContent>

        <TabsContent value="service" className="min-h-0 flex-1 overflow-y-auto p-3">
          {conversation ? (
            <div className="space-y-4">
              <section className="rounded-lg border border-border p-3">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tOps("tabService")}</h4>
                <div className="mt-3 space-y-2 text-xs">
                  <p><span className="text-muted-foreground">{tOps("statusOpen")}: </span>{tOps(`status${(conversation.operational_status ?? conversation.status).replace(/(^|_)(\w)/g, (_, _separator: string, letter: string) => letter.toUpperCase())}`)}</p>
                  <p><span className="text-muted-foreground">{tOps("priority")}: </span>{tOps(`priority${(conversation.priority ?? "normal").charAt(0).toUpperCase()}${(conversation.priority ?? "normal").slice(1)}`)}</p>
                  {(() => {
                    const state: SlaState | null = getConversationSlaState(conversation, now);
                    const minutes = getSlaMinutesRemaining(conversation, now);
                    if (!state) return null;
                    return (
                      <p className={cn(
                        state === "breached" && "text-red-400",
                        state === "warning" && "text-amber-400",
                        state === "paused" && "text-muted-foreground",
                      )}>
                        <Clock className="mr-1 inline size-3" />
                        {state === "paused"
                          ? tOps("slaPaused")
                          : state === "breached"
                            ? tOps("slaOverdue", { minutes: Math.abs(minutes ?? 0) })
                            : tOps("slaRemaining", { minutes: Math.max(minutes ?? 0, 0) })}
                      </p>
                    );
                  })()}
                  {conversation.assigned_agent_id && (
                    <p className="truncate"><span className="text-muted-foreground">{tOps("eventOwner")}: </span>{conversation.assigned_agent_id}</p>
                  )}
                  {conversation.sector_id && (
                    <p className="truncate"><span className="text-muted-foreground">{tOps("eventSector")}: </span>{conversation.sector_id}</p>
                  )}
                </div>
              </section>

              <section className="rounded-lg border border-border p-3">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tOps("nextAction")}</h4>
                <form onSubmit={handleSaveNextAction} className="mt-3 space-y-3">
                  <div className="grid gap-1.5">
                    <label htmlFor="inbox-next-action-type" className="text-xs text-muted-foreground">{tOps("nextActionType")}</label>
                    <select
                      id="inbox-next-action-type"
                      value={actionType}
                      disabled={!canSendMessages || savingAction}
                      onChange={(event) => setActionType(event.target.value as NextActionType | "")}
                      className="h-9 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground"
                    >
                      <option value="">—</option>
                      <option value="reply_customer">{tOps("actionReply")}</option>
                      <option value="call_customer">{tOps("actionCall")}</option>
                      <option value="send_quote">{tOps("actionQuote")}</option>
                      <option value="follow_up">{tOps("actionFollowUp")}</option>
                      <option value="schedule">{tOps("actionSchedule")}</option>
                      <option value="internal_task">{tOps("actionTask")}</option>
                      <option value="check_payment">{tOps("actionPayment")}</option>
                      <option value="other">{tOps("actionOther")}</option>
                    </select>
                  </div>
                  <div className="grid gap-1.5">
                    <label htmlFor="inbox-next-action-date" className="text-xs text-muted-foreground">{tOps("nextActionDate")}</label>
                    <input
                      id="inbox-next-action-date"
                      type="datetime-local"
                      value={actionAt}
                      disabled={!canSendMessages || savingAction}
                      onChange={(event) => setActionAt(event.target.value)}
                      className="h-9 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground"
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <label htmlFor="inbox-next-action-description" className="text-xs text-muted-foreground">{tOps("nextActionDescription")}</label>
                    <textarea
                      id="inbox-next-action-description"
                      maxLength={240}
                      rows={2}
                      value={actionDescription}
                      disabled={!canSendMessages || savingAction}
                      onChange={(event) => setActionDescription(event.target.value)}
                      placeholder={tOps("nextActionDescriptionPlaceholder")}
                      className="w-full resize-none rounded-md border border-border bg-background px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground"
                    />
                  </div>
                  <Button type="submit" size="sm" className="w-full" disabled={!canSendMessages || savingAction || !actionType || !actionAt}>
                    {savingAction && <Loader2 className="size-3 animate-spin" />}
                    {tOps("saveAction")}
                  </Button>
                  {(conversation.next_action_at || conversation.next_action_type || conversation.next_action_description) && (
                    <Button type="button" size="sm" variant="outline" className="w-full" disabled={!canSendMessages || savingAction} onClick={() => void handleCompleteNextAction()}>
                      {tOps("completeAction")}
                    </Button>
                  )}
                  {!conversation.next_action_at && !conversation.next_action_type && !conversation.next_action_description && (
                    <p className="text-center text-[11px] text-muted-foreground">{tOps("noNextAction")}</p>
                  )}
                </form>
              </section>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">{tThread("selectConversation")}</p>
          )}
        </TabsContent>

        <TabsContent value="related" className="min-h-0 flex-1 overflow-y-auto p-3">
          <div className="space-y-4">
            <section>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tSidebar("deals")}</h4>
              <div className="mt-2 space-y-2">
                {deals.length === 0 ? (
                  <p className="text-xs text-muted-foreground">{tSidebar("noDeals")}</p>
                ) : deals.map((deal) => (
                  <div key={deal.id} className="rounded-lg bg-muted px-3 py-2">
                    <p className="text-sm font-medium text-foreground">{deal.title}</p>
                    {deal.stage && <p className="mt-1 text-[10px]" style={{ color: deal.stage.color }}>{deal.stage.name}</p>}
                  </div>
                ))}
              </div>
            </section>
            <section>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tOps("eventTaskCreated")}</h4>
              {conversation && (
                <form onSubmit={handleCreateTask} className="mt-2 space-y-2 rounded-lg border border-border p-2">
                  <input
                    value={taskTitle}
                    onChange={(event) => setTaskTitle(event.target.value)}
                    maxLength={200}
                    required
                    disabled={!canSendMessages || savingTask}
                    placeholder={tOps("taskTitle")}
                    className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground placeholder:text-muted-foreground"
                  />
                  <input
                    type="datetime-local"
                    value={taskDueAt}
                    onChange={(event) => setTaskDueAt(event.target.value)}
                    required
                    disabled={!canSendMessages || savingTask}
                    aria-label={tOps("taskDue")}
                    className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground"
                  />
                  <Button type="submit" size="sm" className="w-full" disabled={!canSendMessages || savingTask || !taskTitle.trim() || !taskDueAt}>
                    {savingTask && <Loader2 className="size-3 animate-spin" />}
                    {tOps("createTask")}
                  </Button>
                </form>
              )}
              <div className="mt-2 space-y-2">
                {tasks.map((task) => (
                  <div key={task.id} className="rounded-lg bg-muted px-3 py-2">
                    <p className="text-xs font-medium text-foreground">{task.title}</p>
                    <p className="mt-1 text-[10px] text-muted-foreground">{format(new Date(task.due_at), "MMM d, yyyy HH:mm")} · {task.status}</p>
                    {task.status === "pending" && canSendMessages && (
                      <Button type="button" size="sm" variant="outline" className="mt-2 h-7 text-[10px]" disabled={savingTask} onClick={() => void handleCompleteTask(task.id)}>
                        {tOps("completeTask")}
                      </Button>
                    )}
                  </div>
                ))}
                {tasks.length === 0 && <p className="text-xs text-muted-foreground">{tOps("noActivity")}</p>}
              </div>
            </section>
          </div>
        </TabsContent>

        <TabsContent value="activity" className="min-h-0 flex-1 overflow-y-auto p-3">
          {activityLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="size-4 animate-spin text-muted-foreground" /></div>
          ) : activityFailed ? (
            <p role="alert" className="text-xs text-destructive">{tOps("loadError")}</p>
          ) : activityTimeline.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">{tOps("noActivity")}</p>
          ) : (
            <div className="space-y-3">
              {activityTimeline.map((item) => {
                if (item.kind === "message") {
                  const messageLabel =
                    item.message.sender_type === "customer"
                      ? "messageIncoming"
                      : item.message.sender_type === "bot"
                        ? "messageAutomatic"
                        : "messageOutgoing";
                  return (
                    <div key={item.id} className="border-l border-border pl-3">
                      <p className="text-xs font-medium text-foreground">{tOps(messageLabel)}</p>
                      <p className="mt-1 line-clamp-2 text-[10px] text-muted-foreground">
                        {item.message.content_text || `[${item.message.content_type}]`}
                      </p>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        {format(new Date(item.created_at), "MMM d, yyyy HH:mm")}
                      </p>
                    </div>
                  );
                }
                if (item.kind === "transfer") {
                  return (
                    <div key={item.id} className="border-l border-border pl-3">
                      <p className="text-xs font-medium text-foreground">{tOps("eventSector")}</p>
                      {item.transfer.note && <p className="mt-1 text-[10px] text-muted-foreground">{item.transfer.note}</p>}
                      <p className="mt-1 text-[10px] text-muted-foreground">{format(new Date(item.created_at), "MMM d, yyyy HH:mm")}</p>
                    </div>
                  );
                }
                return (
                  <div key={item.id} className="border-l border-border pl-3">
                    <p className="text-xs font-medium text-foreground">{tOps(eventLabels[item.event.event_type])}</p>
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {tOps(actorLabels[item.event.actor_type])} · {format(new Date(item.created_at), "MMM d, yyyy HH:mm")}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
