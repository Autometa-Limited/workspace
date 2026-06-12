"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import {
  Bot,
  Send,
  Loader2,
  RefreshCw,
  Pencil,
  Trash2,
  MessageSquare,
  ChevronLeft,
  Coffee,
  CheckSquare,
  X as XIcon,
  Target,
  Zap,
  TrendingUp,
  Sparkles,
  ArrowRight,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useUserSafe } from "@/contexts/user-context";
import { useOrgConfig } from "@/contexts/org-config-context";
import { usePathname, useRouter } from "next/navigation";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolCalls?: ToolCall[];
  attachedTasks?: { id: string; title: string }[];
}

interface ToolCall {
  name: string;
  args: Record<string, unknown>;
  result?: unknown;
  status: "running" | "done" | "error";
}

interface Conversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

type View = "chat" | "history";

// Flip to true to force-show the coffee-spill splash regardless of
// backend health. With the agent route now retrying on 529 and
// falling back to OpenAI when Claude is overloaded, this should stay
// false in normal operation.
const AGENT_MAINTENANCE = false;

const LOADING_PHRASES = [
  "hmm... thinking",
  "cooking your idea...",
  "summoning neurons",
  "brewing a response...",
  "consulting the oracle",
  "spinning up ideas",
  "untangling thoughts...",
  "compiling dad jokes",
  "chasing electrons",
  "sharpening pencils",
  "warming up the brain",
  "reading your mind...",
  "herding ideas...",
  "doing math (badly)",
  "polishing words...",
  "buffering wisdom",
  "caffeinating...",
  "poking the void",
  "consulting a squirrel",
  "decoding your vibes",
];

export function AgentDrawer() {
  const ctx = useUserSafe();
  const user = ctx?.user ?? null;
  const { plural, singular } = useOrgConfig();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("chat");
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [loadingPhrase, setLoadingPhrase] = useState(LOADING_PHRASES[0]);

  useEffect(() => {
    if (!loading) return;
    setLoadingPhrase(
      LOADING_PHRASES[Math.floor(Math.random() * LOADING_PHRASES.length)],
    );
    const interval = setInterval(() => {
      setLoadingPhrase((prev) => {
        let next = prev;
        for (let i = 0; i < 5 && next === prev; i++) {
          next =
            LOADING_PHRASES[Math.floor(Math.random() * LOADING_PHRASES.length)];
        }
        return next;
      });
    }, 2500);
    return () => clearInterval(interval);
  }, [loading]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | "all" | null>(null);

  const orgSlug = pathname?.match(/\/org\/([^/]+)/)?.[1] || "";
  const [hideTrigger, setHideTrigger] = useState(false);

  // Hide/show trigger button when bulk action bar appears/disappears
  useEffect(() => {
    const showHandler = () => setHideTrigger(false);
    const hideHandler = () => setHideTrigger(true);
    window.addEventListener("agent:show-trigger", showHandler);
    window.addEventListener("agent:hide-trigger", hideHandler);
    return () => {
      window.removeEventListener("agent:show-trigger", showHandler);
      window.removeEventListener("agent:hide-trigger", hideHandler);
    };
  }, []);

  // Selected tasks context from bulk action bar
  const [taskContext, setTaskContext] = useState<
    { title: string; id: string }[] | null
  >(null);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as {
        tasks: { title: string; id: string }[];
      };
      if (detail?.tasks?.length) {
        setTaskContext(detail.tasks);
        setOpen(true);
        setTimeout(() => inputRef.current?.focus(), 200);
      }
    };
    window.addEventListener("agent:ask-about-tasks", handler);
    return () => window.removeEventListener("agent:ask-about-tasks", handler);
  }, []);

  // Don't render agent button outside org pages
  if (!orgSlug) return null;

  // Play notification sound
  function playNotificationSound() {
    try {
      const audioCtx = new AudioContext();
      const oscillator = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      oscillator.connect(gain);
      gain.connect(audioCtx.destination);
      oscillator.frequency.value = 800;
      oscillator.type = "sine";
      gain.gain.value = 0.3;
      oscillator.start();
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
      oscillator.stop(audioCtx.currentTime + 0.3);
    } catch {}
  }

  // Send browser notification
  function sendBrowserNotification(text: string) {
    if (!("Notification" in window)) return;
    if (Notification.permission === "granted") {
      new Notification("Assistant", {
        body: text.slice(0, 100),
        icon: "/favicon.ico",
      });
    } else if (Notification.permission !== "denied") {
      Notification.requestPermission();
    }
  }

  const loadConversations = useCallback(async () => {
    if (!orgSlug) return;
    setLoadingHistory(true);
    try {
      const res = await fetch(`/api/agent/history?orgSlug=${orgSlug}`);
      const data = await res.json();
      setConversations(data.conversations || []);
    } catch {}
    setLoadingHistory(false);
  }, [orgSlug]);

  const loadConversation = useCallback(async (convId: string) => {
    try {
      const res = await fetch(`/api/agent/history?conversationId=${convId}`);
      const data = await res.json();
      const msgs: Message[] = (data.messages || []).map(
        (m: {
          id: string;
          role: string;
          content: string;
          tool_calls: ToolCall[] | null;
        }) => ({
          id: m.id,
          role: m.role as "user" | "assistant",
          content: m.content,
          toolCalls: undefined,
        }),
      );
      setMessages(msgs);
      setConversationId(convId);
      setView("chat");
    } catch {}
  }, []);

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget) return;

    try {
      if (deleteTarget === "all") {
        // Delete all conversations one by one
        const results = await Promise.all(
          conversations.map((c) =>
            fetch(`/api/agent/history?conversationId=${c.id}`, {
              method: "DELETE",
            }),
          ),
        );
        const allOk = results.every((r) => r.ok);
        if (allOk) {
          setConversations([]);
          setConversationId(null);
          setMessages([]);
        }
      } else {
        const res = await fetch(
          `/api/agent/history?conversationId=${deleteTarget}`,
          { method: "DELETE" },
        );
        if (res.ok) {
          setConversations((prev) => prev.filter((c) => c.id !== deleteTarget));
          if (conversationId === deleteTarget) {
            setConversationId(null);
            setMessages([]);
          }
        }
      }
    } catch (err) {
      console.error("Delete failed:", err);
    }
    setDeleteTarget(null);
  }, [deleteTarget, conversations, conversationId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (open && inputRef.current && view === "chat") {
      inputRef.current.focus();
    }
    if (open && view === "history") {
      loadConversations();
    }
  }, [open, view, loadConversations]);

  function startNewChat() {
    setConversationId(null);
    setMessages([]);
    setView("chat");
  }

  async function handleSend() {
    if (!input.trim() || loading) return;

    // Attach task context to the message if tasks were selected.
    // Keep the context across turns — user clears via the X on the chip
    // or by making a new selection.
    let messageContent = input.trim();
    const attached =
      taskContext && taskContext.length > 0 ? [...taskContext] : undefined;
    if (attached) {
      const taskList = attached
        .map((t) => `- ${t.title} (id: ${t.id})`)
        .join("\n");
      messageContent = `[Selected tasks:\n${taskList}]\n\n${messageContent}`;
    }

    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: input.trim(),
      attachedTasks: attached,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setLoading(true);

    try {
      const response = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: messageContent, // Send with context to agent
          conversationId,
          orgSlug,
        }),
      });

      if (!response.ok) throw new Error("Agent request failed");

      // Handle SSE streaming response
      const reader = response.body?.getReader();
      if (!reader) throw new Error("No response body");

      const decoder = new TextDecoder();
      let fullContent = "";
      let allToolCalls: unknown[] = [];
      let streamConvId = conversationId;

      // Add placeholder assistant message for streaming
      const assistantId = crypto.randomUUID();
      setMessages((prev) => [
        ...prev,
        { id: assistantId, role: "assistant", content: "" },
      ]);

      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const event = JSON.parse(line.slice(6));
            if (event.type === "text") {
              fullContent += event.content;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: fullContent } : m,
                ),
              );
            } else if (event.type === "tools") {
              allToolCalls = event.toolCalls || [];
              if (event.conversationId) streamConvId = event.conversationId;
            } else if (event.type === "done") {
              if (event.conversationId) streamConvId = event.conversationId;
            } else if (event.type === "error") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        content:
                          event.error ||
                          "Something went wrong. Please try again.",
                      }
                    : m,
                ),
              );
            }
          } catch {}
        }
      }

      if (!fullContent) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId && !m.content
              ? { ...m, content: "No response received. Please try again." }
              : m,
          ),
        );
      }

      if (!conversationId && streamConvId) {
        setConversationId(streamConvId);
      }

      // Tool calls tracked internally but not shown to users

      // Sound alert + browser notification
      playNotificationSound();
      if (document.hidden) {
        sendBrowserNotification("Agent has finished responding");
      }

      if (allToolCalls.length > 0) {
        router.refresh();
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: "Sorry, something went wrong. Please try again.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  function handleEditMessage(messageId: string) {
    const msg = messages.find((m) => m.id === messageId);
    if (!msg || msg.role !== "user") return;
    const msgIndex = messages.findIndex((m) => m.id === messageId);
    setMessages(messages.slice(0, msgIndex));
    setInput(msg.content);
    inputRef.current?.focus();
  }

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className={`relative ${hideTrigger ? "hidden" : ""}`}
            title="Assistant"
          >
            <Bot className="h-5 w-5" />
          </Button>
        </SheetTrigger>
        <SheetContent
          side="right"
          className="w-full sm:w-[440px] md:w-[500px] p-0 flex flex-col [&>button:first-child]:hidden bg-gradient-to-b from-orange-50/60 via-background to-background dark:from-orange-950/20 dark:via-background"
        >
          {AGENT_MAINTENANCE ? (
            <div className="flex-1 flex flex-col items-center justify-center bg-zinc-950 text-white relative overflow-hidden">
              {/* Splatter dots */}
              <div className="absolute inset-0 pointer-events-none">
                {[...Array(40)].map((_, i) => (
                  <div
                    key={i}
                    className="absolute rounded-full bg-white/10"
                    style={{
                      width: `${2 + Math.random() * 4}px`,
                      height: `${2 + Math.random() * 4}px`,
                      top: `${Math.random() * 100}%`,
                      left: `${Math.random() * 100}%`,
                    }}
                  />
                ))}
              </div>

              {/* Coffee icon */}
              <div className="relative z-10 flex flex-col items-center px-8">
                <div className="mb-8 -rotate-12">
                  <Coffee className="h-24 w-24 text-white" strokeWidth={1.2} />
                </div>

                {/* Text */}
                <p className="text-xs tracking-[0.3em] text-zinc-500 font-mono mb-1">
                  ONE OF THOSE
                </p>
                <p
                  className="text-xl font-mono font-black tracking-[0.2em] text-white mb-8"
                  style={{
                    fontFamily: "'Courier New', 'JetBrains Mono', monospace",
                    textShadow: "0 0 10px rgba(255,255,255,0.1)",
                  }}
                >
                  D A Y S
                </p>

                <p className="text-zinc-400 text-xs text-center max-w-[240px] mb-6">
                  Our AI Agent spilled its coffee and is taking a quick break.
                  Back shortly!
                </p>

                <div className="flex items-center gap-2 text-xs text-zinc-600">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
                  Maintenance in progress
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Header */}
              <SheetHeader className="px-4 py-3 border-b border-border/40 shrink-0 bg-background/40 backdrop-blur-sm">
                <div className="flex items-center gap-3">
                  {view === "history" && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setView("chat")}
                      className="shrink-0 -ml-1"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </Button>
                  )}
                  <div className="relative h-9 w-9 shrink-0">
                    <div className="absolute inset-0 rounded-full bg-gradient-to-br from-orange-400 to-orange-600 shadow-sm shadow-orange-500/30 flex items-center justify-center">
                      <Sparkles className="h-[18px] w-[18px] text-white" />
                    </div>
                    <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-background" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <SheetTitle className="text-base">
                      {view === "history" ? "Chat History" : "Assistant"}
                    </SheetTitle>
                    <p className="text-xs text-muted-foreground truncate">
                      {view === "history"
                        ? "Your previous conversations"
                        : `Manage ${plural("OKRs")}, ${plural(
                            "Tasks",
                          ).toLowerCase()}, ${plural(
                            "Sprints",
                          ).toLowerCase()} — all from here`}
                    </p>
                  </div>
                  {view === "chat" && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setView("history")}
                      title="Chat History"
                      className="shrink-0"
                    >
                      <MessageSquare className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </SheetHeader>

              {/* History View */}
              {view === "history" && (
                <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={startNewChat}
                    className="w-full mb-3"
                  >
                    <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                    New Chat
                  </Button>

                  {loadingHistory && (
                    <div className="flex justify-center py-8">
                      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                    </div>
                  )}

                  {!loadingHistory && conversations.length === 0 && (
                    <p className="text-center text-sm text-muted-foreground py-8">
                      No conversations yet
                    </p>
                  )}

                  {conversations.map((conv) => (
                    <div
                      key={conv.id}
                      className={`group flex items-center gap-2 px-3 py-2.5 rounded-lg border cursor-pointer hover:bg-muted transition-colors ${
                        conversationId === conv.id
                          ? "bg-muted border-primary/30"
                          : ""
                      }`}
                      onClick={() => loadConversation(conv.id)}
                    >
                      <MessageSquare className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">
                          {conv.title}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(conv.updated_at).toLocaleDateString()}
                        </p>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget(conv.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded-md hover:bg-red-100 dark:hover:bg-red-900/30 transition-opacity"
                        title="Delete conversation"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-red-500" />
                      </button>
                    </div>
                  ))}

                  {!loadingHistory && conversations.length > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDeleteTarget("all")}
                      className="w-full mt-3 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 border-red-200 dark:border-red-900/30"
                    >
                      <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                      Delete All Chats
                    </Button>
                  )}
                </div>
              )}

              {/* Chat View */}
              {view === "chat" && (
                <>
                  {/* Messages */}
                  <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
                    {/* New Chat button - sticky top */}
                    {messages.length > 0 && (
                      <div className="sticky top-0 z-10 flex justify-center pb-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={startNewChat}
                          className="rounded-full shadow-sm bg-background/95 backdrop-blur"
                        >
                          <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                          New Chat
                        </Button>
                      </div>
                    )}

                    {messages.length === 0 && (
                      <div className="relative flex flex-col items-center justify-center min-h-full text-center gap-6 px-2 py-6">
                        {/* Ambient gradient blobs */}
                        <div className="pointer-events-none absolute -top-6 right-2 h-40 w-40 rounded-full bg-orange-400/20 blur-3xl" />
                        <div className="pointer-events-none absolute bottom-10 -left-6 h-36 w-36 rounded-full bg-sky-400/15 blur-3xl" />

                        {/* Avatar with soft glow */}
                        <div className="relative">
                          <div className="absolute inset-0 -m-3 rounded-full bg-orange-500/20 blur-2xl" />
                          <div className="relative h-20 w-20 rounded-full bg-gradient-to-br from-orange-400 to-orange-600 flex items-center justify-center shadow-lg shadow-orange-500/30">
                            <Sparkles className="h-9 w-9 text-white" />
                          </div>
                        </div>

                        {/* Big friendly greeting */}
                        <div className="relative space-y-1.5">
                          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
                            Hi
                            {user?.name
                              ? `, ${user.name.split(" ")[0]}`
                              : " there"}{" "}
                            <span className="inline-block animate-pulse">👋</span>
                          </h2>
                          <TypingText
                            text="How can I help you today?"
                            className="block text-base text-muted-foreground min-h-[1.6rem]"
                          />
                        </div>

                        {/* Suggestions as soft pills */}
                        <div className="relative grid grid-cols-1 gap-2.5 w-full max-w-xs">
                          {[
                            {
                              label: `Show my team's ${plural("OKRs")}`,
                              icon: Target,
                              tint: "text-emerald-600 bg-emerald-500/10",
                            },
                            {
                              label: `Plan a new ${singular(
                                "Sprints",
                              ).toLowerCase()}`,
                              icon: Zap,
                              tint: "text-amber-600 bg-amber-500/10",
                            },
                            {
                              label: `What are today's ${plural(
                                "Tasks",
                              ).toLowerCase()}?`,
                              icon: CheckSquare,
                              tint: "text-sky-600 bg-sky-500/10",
                            },
                            {
                              label: "Review team progress",
                              icon: TrendingUp,
                              tint: "text-orange-600 bg-orange-500/10",
                            },
                          ].map(({ label, icon: Icon, tint }) => (
                            <button
                              key={label}
                              onClick={() => {
                                setInput(label);
                                inputRef.current?.focus();
                              }}
                              className="group flex items-center gap-3 text-left text-sm pl-2.5 pr-3.5 py-2.5 rounded-full border border-border/60 bg-card/70 backdrop-blur-sm hover:bg-card hover:border-orange-400/50 hover:shadow-md hover:shadow-orange-500/5 transition-all"
                            >
                              <span
                                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${tint}`}
                              >
                                <Icon className="h-4 w-4" />
                              </span>
                              <span className="flex-1 text-foreground/90">
                                {label}
                              </span>
                              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground/40 group-hover:text-orange-500 group-hover:translate-x-0.5 transition-all" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {messages
                      .filter((m) => m.content || m.toolCalls?.length)
                      .map((message) => (
                        <div
                          key={message.id}
                          className={`group flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
                        >
                          {message.role === "user" && !loading && (
                            <div className="opacity-0 group-hover:opacity-100 transition-opacity self-center mr-1.5 flex gap-0.5">
                              <button
                                onClick={() => handleEditMessage(message.id)}
                                className="p-1 rounded-md hover:bg-muted"
                                title="Edit & resend"
                              >
                                <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                              </button>
                              <button
                                onClick={() => {
                                  const msgIndex = messages.findIndex(
                                    (m) => m.id === message.id,
                                  );
                                  const newMessages = messages.filter(
                                    (_, i) =>
                                      i !== msgIndex && i !== msgIndex + 1,
                                  );
                                  setMessages(newMessages);
                                }}
                                className="p-1 rounded-md hover:bg-red-100 dark:hover:bg-red-900/30"
                                title="Delete message"
                              >
                                <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-red-500" />
                              </button>
                            </div>
                          )}
                          <div
                            className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                              message.role === "user"
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted"
                            }`}
                          >
                            {/* Attached tasks shown as cards in user bubble */}
                            {message.attachedTasks &&
                              message.attachedTasks.length > 0 && (
                                <div className="mb-2 pb-2 border-b border-primary-foreground/20 space-y-1">
                                  {message.attachedTasks.map((t) => (
                                    <div
                                      key={t.id}
                                      className="flex items-center gap-1.5 text-xs opacity-80"
                                    >
                                      <CheckSquare className="h-3 w-3 shrink-0" />
                                      <span className="truncate">
                                        {t.title}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            <div className="prose prose-sm dark:prose-invert max-w-none [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
                              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                {message.content}
                              </ReactMarkdown>
                            </div>
                          </div>
                        </div>
                      ))}

                    {loading &&
                      !messages.some(
                        (m) =>
                          m.content &&
                          m === messages[messages.length - 1] &&
                          m.role === "assistant",
                      ) && (
                        <div className="flex justify-start">
                          <div className="bg-muted rounded-2xl px-4 py-3">
                            <div className="flex items-center gap-3">
                              <div className="relative h-8 w-8 shrink-0">
                                <div className="absolute inset-0 rounded-full bg-gradient-to-br from-orange-400/15 to-orange-600/15 flex items-center justify-center">
                                  <Sparkles className="h-4 w-4 text-orange-500" />
                                </div>
                                <div className="absolute inset-0 rounded-full border-2 border-orange-500/30 border-t-orange-500 animate-spin" />
                              </div>
                              <div className="flex flex-col gap-1">
                                <span className="text-sm text-muted-foreground">
                                  {loadingPhrase}
                                </span>
                                <div className="flex gap-1">
                                  <span className="h-1.5 w-1.5 rounded-full bg-primary/40 animate-bounce [animation-delay:0ms]" />
                                  <span className="h-1.5 w-1.5 rounded-full bg-primary/40 animate-bounce [animation-delay:150ms]" />
                                  <span className="h-1.5 w-1.5 rounded-full bg-primary/40 animate-bounce [animation-delay:300ms]" />
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                    <div ref={messagesEndRef} />
                  </div>

                  {/* Input */}
                  <div className="border-t border-border/50 px-4 py-3 shrink-0 bg-background/60 backdrop-blur-sm">
                    {taskContext && taskContext.length > 0 && (
                      <div className="mb-2 rounded-lg border bg-muted/30 p-2">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
                            {taskContext.length}{" "}
                            {singular("Tasks").toLowerCase()}
                            {taskContext.length !== 1 ? "s" : ""} selected
                          </span>
                          <button
                            onClick={() => {
                              setTaskContext(null);
                              window.dispatchEvent(
                                new Event("agent:clear-selection"),
                              );
                            }}
                            className="text-muted-foreground hover:text-foreground"
                          >
                            <XIcon className="h-3 w-3" />
                          </button>
                        </div>
                        <div className="space-y-1 max-h-24 overflow-y-auto">
                          {taskContext.map((t) => (
                            <div
                              key={t.id}
                              className="flex items-center gap-1.5 text-xs text-foreground"
                            >
                              <CheckSquare className="h-3 w-3 text-primary shrink-0" />
                              <span className="truncate">{t.title}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="flex items-end gap-2 rounded-3xl border border-border/70 bg-background/80 shadow-sm focus-within:border-orange-400/60 focus-within:ring-2 focus-within:ring-orange-500/15 transition-all pl-4 pr-1.5 py-1.5">
                      <textarea
                        ref={inputRef}
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder="Ask me anything…"
                        rows={1}
                        className="flex-1 resize-none bg-transparent py-1.5 text-sm focus:outline-none max-h-32"
                        style={{ minHeight: "32px" }}
                        disabled={loading}
                      />
                      <Button
                        size="icon"
                        onClick={handleSend}
                        disabled={!input.trim() || loading}
                        className="rounded-full shrink-0 h-9 w-9 bg-gradient-to-br from-orange-400 to-orange-600 hover:from-orange-500 hover:to-orange-700 text-white shadow-md shadow-orange-500/20 disabled:opacity-40 disabled:shadow-none"
                      >
                        <Send className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deleteTarget === "all"
                ? "Delete all chats?"
                : "Delete this chat?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget === "all"
                ? "This will permanently delete all your conversations. This action cannot be undone."
                : "This conversation will be permanently deleted. This action cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-red-500 hover:bg-red-600"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/**
 * Types out `text` one character at a time on mount — used for the assistant's
 * greeting so the panel feels alive when it opens. A blinking caret trails the
 * text until it finishes.
 */
function TypingText({
  text,
  speed = 26,
  className,
}: {
  text: string;
  speed?: number;
  className?: string;
}) {
  const [shown, setShown] = useState("");

  useEffect(() => {
    setShown("");
    let i = 0;
    const id = setInterval(() => {
      i++;
      setShown(text.slice(0, i));
      if (i >= text.length) clearInterval(id);
    }, speed);
    return () => clearInterval(id);
  }, [text, speed]);

  const done = shown.length >= text.length;

  return (
    <span className={className}>
      {shown}
      <span
        className={`inline-block w-px h-[1em] align-middle -mb-0.5 ml-0.5 bg-orange-500 ${
          done ? "opacity-0" : "animate-pulse"
        }`}
      />
    </span>
  );
}
