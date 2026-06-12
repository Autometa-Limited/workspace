"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import {
  LayoutDashboard,
  Target,
  CheckSquare,
  Calendar,
  AlertTriangle,
  BarChart3,
  MessageSquare,
  Users,
  Settings,
  Plus,
  ClipboardList,
  Gauge,
  FileText,
  Repeat,
  Kanban,
  ArrowRight,
  Database,
  Clock,
  Search,
  ArrowUpDown,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { workspacePageHref } from "@/lib/utils/page-slug";
import {
  readWorkspaceRecents,
  type WorkspaceRecent,
} from "@/components/workspace/workspace-recent-tracker";
import { RenderStoredIcon } from "@/components/workspace/render-stored-icon";
import {
  searchWorkspace,
  getTeamspaces,
  type WorkspaceSearchResult,
  type WorkspaceTeamspace,
} from "@/lib/actions/workspace";

interface CommandPaletteProps {
  orgSlug: string;
  orgId: string;
  teams?: Array<{ id: string; slug: string; name: string }>;
  hasWorkspace?: boolean;
}

// Navigation items — filtered client-side in browse mode
const NAV_ITEMS = [
  { label: "Dashboard", path: "", icon: LayoutDashboard },
  { label: "Tasks", path: "/tasks", icon: CheckSquare },
  { label: "OKRs", path: "/okrs", icon: Target },
  { label: "KPIs", path: "/kpis", icon: Gauge },
  { label: "Standups", path: "/standups", icon: MessageSquare },
  { label: "Blockers", path: "/blockers", icon: AlertTriangle },
  { label: "Periods", path: "/periods", icon: Calendar },
  { label: "Retros", path: "/retros", icon: Repeat },
  { label: "Analytics", path: "/analytics", icon: BarChart3 },
  { label: "Activity Log", path: "/activity", icon: ClipboardList },
];

const QUICK_ACTIONS = [
  { label: "New Standup", path: "/standups/new", shortcut: "S" },
  { label: "New Task", path: "/tasks?action=create", shortcut: "T" },
  { label: "New KPI", path: "/kpis?action=create", shortcut: "K" },
  { label: "New Blocker", path: "/blockers?action=create", shortcut: "B" },
  { label: "New OKR", path: "/okrs?action=create", shortcut: "O" },
  { label: "New Retro", path: "/retros?action=create", shortcut: "R" },
];

export function CommandPalette({
  orgSlug,
  orgId,
  teams = [],
  hasWorkspace = false,
}: CommandPaletteProps) {
  const [open, setOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [recents, setRecents] = React.useState<WorkspaceRecent[]>([]);
  const [searchResults, setSearchResults] = React.useState<WorkspaceSearchResult[]>([]);
  const [isSearching, setIsSearching] = React.useState(false);
  const [filterType, setFilterType] = React.useState<"all" | "page" | "database" | "row" | "content">("all");
  const [sortOrder, setSortOrder] = React.useState<"relevance" | "az" | "za">("relevance");
  // Facets (Batch G). Loaded lazily on first open so the palette's
  // initial render stays instant — getTeamspaces is a single round
  // trip but we only need it once per session.
  const [teamspaceFilter, setTeamspaceFilter] = React.useState<string>("all");
  const [dateFilter, setDateFilter] = React.useState<"any" | "today" | "week" | "month">("any");
  const [teamspaces, setTeamspaces] = React.useState<WorkspaceTeamspace[]>([]);
  const teamspacesLoadedRef = React.useRef(false);
  // Generation counter: if the user types more before the server responds,
  // we discard the stale result so it never overwrites a newer one.
  const searchGenRef = React.useRef(0);
  const router = useRouter();

  // Keyboard shortcut to open palette. Cmd/Ctrl+K is the action menu,
  // Cmd/Ctrl+P mirrors Notion's quick-find shortcut. We don't try to
  // intercept Cmd+P when it's the browser's print dialog inside an
  // input — only when no INPUT/TEXTAREA/contentEditable currently has
  // focus, so power users keep print on form pages and we keep
  // Cmd+P-to-jump everywhere else.
  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const cmdOrCtrl = e.metaKey || e.ctrlKey;
      if (!cmdOrCtrl) return;
      if (e.key === "k") {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      if (e.key === "p") {
        const target = e.target as HTMLElement | null;
        const isInsideEditable =
          !!target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.isContentEditable);
        if (isInsideEditable) return;
        e.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  // Reset state when closed
  React.useEffect(() => {
    if (!open) {
      setSearchQuery("");
      setSearchResults([]);
      setIsSearching(false);
      setFilterType("all");
      setSortOrder("relevance");
      setTeamspaceFilter("all");
      setDateFilter("any");
    }
  }, [open]);

  // Lazy-load teamspaces once for the facet dropdown. Doesn't block
  // the palette's first paint — fires after open and caches via the
  // ref so reopens don't re-fetch.
  React.useEffect(() => {
    if (!open || !hasWorkspace || teamspacesLoadedRef.current) return;
    teamspacesLoadedRef.current = true;
    getTeamspaces(orgId)
      .then((rows) => setTeamspaces(rows))
      .catch(() => {
        teamspacesLoadedRef.current = false;
      });
  }, [open, hasWorkspace, orgId]);

  // Read recents on open
  React.useEffect(() => {
    if (!open || !hasWorkspace) return;
    setRecents(readWorkspaceRecents(orgSlug));
  }, [open, hasWorkspace, orgSlug]);

  // Debounced server search (fires when query >= 2 chars).
  // Generation counter prevents a slow earlier response from overwriting
  // results for the query the user is currently looking at.
  React.useEffect(() => {
    if (!hasWorkspace || searchQuery.length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    const gen = ++searchGenRef.current;
    const timer = setTimeout(async () => {
      const results = await searchWorkspace(orgId, searchQuery);
      if (searchGenRef.current !== gen) return; // stale — discard
      setSearchResults(results);
      setIsSearching(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery, orgId, hasWorkspace]);

  // Modifier state — cmdk's onSelect doesn't expose the keyboard event,
  // so we track Cmd/Ctrl independently and read it when the user hits
  // Enter. Cmd+Enter opens the result in a new tab instead of replacing
  // the current page.
  const modifierHeldRef = React.useRef(false);
  React.useEffect(() => {
    if (!open) {
      modifierHeldRef.current = false;
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      modifierHeldRef.current = e.metaKey || e.ctrlKey;
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("keyup", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("keyup", onKey);
    };
  }, [open]);

  const go = (path: string) => {
    if (modifierHeldRef.current) {
      window.open(`/org/${orgSlug}${path}`, "_blank", "noopener,noreferrer");
      modifierHeldRef.current = false;
      return;
    }
    setOpen(false);
    router.push(`/org/${orgSlug}${path}`);
  };

  const goPage = (page: { id: string; title: string }) => {
    const href = workspacePageHref(orgSlug, page);
    if (modifierHeldRef.current) {
      window.open(href, "_blank", "noopener,noreferrer");
      modifierHeldRef.current = false;
      return;
    }
    setOpen(false);
    router.push(href);
  };

  // Client-side filter + sort applied to server results (no extra request)
  const filteredResults = React.useMemo(() => {
    let results = searchResults;
    if (filterType === "page")     results = results.filter((r) => r.result_type === "page" && r.page_type === "page");
    else if (filterType === "database") results = results.filter((r) => r.result_type === "page" && r.page_type === "database");
    else if (filterType === "row")      results = results.filter((r) => r.result_type === "row");
    else if (filterType === "content")  results = results.filter((r) => r.result_type === "content");

    // Teamspace facet — "private" matches NULL (no teamspace).
    if (teamspaceFilter !== "all") {
      const want = teamspaceFilter === "private" ? null : teamspaceFilter;
      results = results.filter((r) => (r.teamspace_id ?? null) === want);
    }

    // Date facet — measured against now() in the browser; close-enough
    // for a search palette and avoids a server round trip.
    if (dateFilter !== "any") {
      const now = Date.now();
      const ONE_DAY = 24 * 60 * 60 * 1000;
      const cutoff =
        dateFilter === "today" ? now - ONE_DAY
        : dateFilter === "week" ? now - 7 * ONE_DAY
        : now - 30 * ONE_DAY;
      results = results.filter((r) => {
        if (!r.updated_at) return false;
        return Date.parse(r.updated_at) >= cutoff;
      });
    }

    if (sortOrder === "az") results = [...results].sort((a, b) => a.page_title.localeCompare(b.page_title));
    else if (sortOrder === "za") results = [...results].sort((a, b) => b.page_title.localeCompare(a.page_title));
    // "relevance" keeps server order

    return results;
  }, [searchResults, filterType, sortOrder, teamspaceFilter, dateFilter]);

  const pageResults    = filteredResults.filter((r) => r.result_type === "page");
  const rowResults     = filteredResults.filter((r) => r.result_type === "row");
  const contentResults = filteredResults.filter((r) => r.result_type === "content");

  const FILTER_CHIPS: { value: typeof filterType; label: string }[] = [
    { value: "all",      label: "All" },
    { value: "page",     label: "Pages" },
    { value: "database", label: "Databases" },
    { value: "row",      label: "Rows" },
    { value: "content",  label: "Content" },
  ];

  // In browse mode: client-side filter nav/actions by typed text
  const lowerQ = searchQuery.toLowerCase();
  const matchLabel = (label: string) => !lowerQ || label.toLowerCase().includes(lowerQ);
  const filteredNav = NAV_ITEMS.filter((item) => matchLabel(item.label));
  const filteredActions = QUICK_ACTIONS.filter((item) => matchLabel(item.label));

  const isSearchMode = searchQuery.length >= 2;

  return (
    // shouldFilter=false when in search mode so content-match items
    // (whose title may not match the query) are not hidden by cmdk
    <CommandDialog open={open} onOpenChange={setOpen} shouldFilter={!isSearchMode}>
      <CommandInput
        placeholder="Search pages, jump anywhere…"
        value={searchQuery}
        onValueChange={setSearchQuery}
      />

      {/* Filter + Sort bar — only in search mode */}
      {isSearchMode && (
        <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-border/50 flex-wrap">
          {FILTER_CHIPS.map((chip) => (
            <button
              key={chip.value}
              onClick={() => setFilterType(chip.value)}
              className={cn(
                "px-2 py-0.5 rounded-full text-xs font-medium transition-colors",
                filterType === chip.value
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {chip.label}
            </button>
          ))}
          <button
            onClick={() => setSortOrder((s) => s === "relevance" ? "az" : s === "az" ? "za" : "relevance")}
            className="ml-auto flex items-center gap-1 px-2 py-0.5 rounded-full text-xs text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
            title="Toggle sort"
          >
            <ArrowUpDown className="h-3 w-3" />
            {sortOrder === "relevance" ? "Relevance" : sortOrder === "az" ? "A → Z" : "Z → A"}
          </button>
        </div>
      )}

      {/* Facet row — only in search mode, only when workspace is available */}
      {isSearchMode && hasWorkspace && (
        <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border/50 flex-wrap text-xs">
          <span className="text-muted-foreground">In</span>
          <select
            value={teamspaceFilter}
            onChange={(e) => setTeamspaceFilter(e.target.value)}
            className="bg-muted/60 hover:bg-muted text-foreground rounded px-1.5 py-0.5 outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="all">Any teamspace</option>
            <option value="private">Private</option>
            {teamspaces.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <span className="text-muted-foreground ml-2">Updated</span>
          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as "any" | "today" | "week" | "month")}
            className="bg-muted/60 hover:bg-muted text-foreground rounded px-1.5 py-0.5 outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="any">Anytime</option>
            <option value="today">Last 24h</option>
            <option value="week">Last 7 days</option>
            <option value="month">Last 30 days</option>
          </select>
          {(teamspaceFilter !== "all" || dateFilter !== "any") && (
            <button
              onClick={() => {
                setTeamspaceFilter("all");
                setDateFilter("any");
              }}
              className="ml-auto text-muted-foreground hover:text-foreground underline"
            >
              Reset
            </button>
          )}
        </div>
      )}

      <CommandList className="max-h-[380px]">

        {/* ── SEARCH MODE ── */}
        {isSearchMode && (
          <>
            {isSearching && (
              <div className="py-6 text-center text-sm text-muted-foreground">
                Searching…
              </div>
            )}

            {!isSearching && filteredResults.length === 0 && (
              <CommandEmpty>
                {searchResults.length > 0
                  ? `No ${filterType === "all" ? "" : filterType + " "}results — try a different filter`
                  : `No results found for "${searchQuery}"`}
              </CommandEmpty>
            )}

            {!isSearching && pageResults.length > 0 && (
              <CommandGroup heading="Pages">
                {pageResults.map((r) => (
                  <CommandItem
                    key={`sr-page-${r.page_id}`}
                    onSelect={() => goPage({ id: r.page_id, title: r.page_title })}
                  >
                    {r.page_icon ? (
                      <span className="mr-2 inline-flex items-center shrink-0">
                        <RenderStoredIcon value={r.page_icon} size={16} />
                      </span>
                    ) : r.page_type === "database" ? (
                      <Database className="mr-2 h-4 w-4 text-muted-foreground shrink-0" />
                    ) : (
                      <FileText className="mr-2 h-4 w-4 text-muted-foreground shrink-0" />
                    )}
                    <span className="truncate">{r.page_title}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {!isSearching && rowResults.length > 0 && (
              <>
                {pageResults.length > 0 && <CommandSeparator />}
                <CommandGroup heading="In databases">
                  {rowResults.map((r) => (
                    <CommandItem
                      key={`sr-row-${r.page_id}`}
                      onSelect={() => goPage({ id: r.page_id, title: r.page_title })}
                    >
                      <Database className="mr-2 h-4 w-4 text-muted-foreground shrink-0" />
                      <span className="truncate flex-1">{r.page_title}</span>
                      {r.snippet && (
                        <span className="ml-2 text-xs text-muted-foreground/60 truncate max-w-[160px]">
                          {r.snippet}
                        </span>
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}

            {!isSearching && contentResults.length > 0 && (
              <>
                {(pageResults.length > 0 || rowResults.length > 0) && <CommandSeparator />}
                <CommandGroup heading="In content">
                  {contentResults.map((r) => (
                    <CommandItem
                      key={`sr-content-${r.page_id}`}
                      onSelect={() => goPage({ id: r.page_id, title: r.page_title })}
                    >
                      {r.page_icon ? (
                        <span className="mr-2 inline-flex items-center shrink-0">
                          <RenderStoredIcon value={r.page_icon} size={16} />
                        </span>
                      ) : (
                        <Search className="mr-2 h-4 w-4 text-muted-foreground shrink-0" />
                      )}
                      <span className="truncate font-medium flex-1">{r.page_title}</span>
                      {r.snippet && (
                        <span className="ml-2 text-xs text-muted-foreground/60 truncate max-w-[180px]">
                          {r.snippet}
                        </span>
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}
          </>
        )}

        {/* ── BROWSE MODE ── */}
        {!isSearchMode && (
          <>
            {/* Recents */}
            {hasWorkspace && recents.length > 0 && (
              <>
                <CommandGroup heading="Recent">
                  {recents.slice(0, 5).map((r) => (
                    <CommandItem
                      key={`recent-${r.id}`}
                      value={`recent ${r.title}`}
                      onSelect={() => goPage({ id: r.id, title: r.title })}
                    >
                      {r.icon ? (
                        <span className="mr-2 inline-flex items-center">
                          <RenderStoredIcon value={r.icon} size={16} />
                        </span>
                      ) : r.page_type === "database" ? (
                        <Database className="mr-2 h-4 w-4 text-muted-foreground" />
                      ) : (
                        <FileText className="mr-2 h-4 w-4 text-muted-foreground" />
                      )}
                      <span className="truncate">{r.title}</span>
                      <Clock className="ml-auto h-3 w-3 text-muted-foreground/60" />
                    </CommandItem>
                  ))}
                </CommandGroup>
                <CommandSeparator />
              </>
            )}

            {/* Quick Actions */}
            {filteredActions.length > 0 && (
              <>
                <CommandGroup heading="Quick Actions">
                  {filteredActions.map((action) => (
                    <CommandItem
                      key={action.label}
                      value={action.label}
                      onSelect={() => go(action.path)}
                    >
                      <Plus className="mr-2 h-4 w-4" />
                      {action.label}
                      <CommandShortcut>{action.shortcut}</CommandShortcut>
                    </CommandItem>
                  ))}
                </CommandGroup>
                <CommandSeparator />
              </>
            )}

            {/* Navigate */}
            {filteredNav.length > 0 && (
              <>
                <CommandGroup heading="Navigate">
                  {filteredNav.map((item) => (
                    <CommandItem
                      key={item.label}
                      value={item.label}
                      onSelect={() => go(item.path)}
                    >
                      <item.icon className="mr-2 h-4 w-4" />
                      {item.label}
                    </CommandItem>
                  ))}
                  {hasWorkspace && matchLabel("Workspace") && (
                    <CommandItem value="Workspace" onSelect={() => go("/workspace")}>
                      <FileText className="mr-2 h-4 w-4" />
                      Workspace
                    </CommandItem>
                  )}
                </CommandGroup>
              </>
            )}

            {/* Teams */}
            {teams.length > 0 && teams.some((t) => matchLabel(t.name)) && (
              <>
                <CommandSeparator />
                <CommandGroup heading="Teams">
                  {teams
                    .filter((t) => matchLabel(t.name))
                    .map((team) => (
                      <CommandItem
                        key={team.id}
                        value={team.name}
                        onSelect={() => go(`/team/${team.slug}/board`)}
                      >
                        <Kanban className="mr-2 h-4 w-4" />
                        {team.name}
                        <ArrowRight className="ml-auto h-3 w-3 text-muted-foreground" />
                      </CommandItem>
                    ))}
                </CommandGroup>
              </>
            )}

            {/* Settings */}
            <CommandSeparator />
            <CommandGroup heading="Settings">
              {matchLabel("Manage Teams") && (
                <CommandItem value="Manage Teams" onSelect={() => go("/settings/teams")}>
                  <Users className="mr-2 h-4 w-4" />
                  Manage Teams
                </CommandItem>
              )}
              {matchLabel("Manage People") && (
                <CommandItem value="Manage People" onSelect={() => go("/settings/people")}>
                  <Users className="mr-2 h-4 w-4" />
                  Manage People
                </CommandItem>
              )}
              {matchLabel("Integrations") && (
                <CommandItem value="Integrations" onSelect={() => go("/settings/integrations")}>
                  <Settings className="mr-2 h-4 w-4" />
                  Integrations
                </CommandItem>
              )}
            </CommandGroup>
          </>
        )}
      </CommandList>
      <div className="border-t border-border/50 px-3 py-1.5 flex items-center gap-3 text-[11px] text-muted-foreground/80">
        <span className="flex items-center gap-1">
          <kbd className="px-1.5 py-0.5 bg-muted/60 rounded text-[10px] font-mono">↑↓</kbd>
          navigate
        </span>
        <span className="flex items-center gap-1">
          <kbd className="px-1.5 py-0.5 bg-muted/60 rounded text-[10px] font-mono">↵</kbd>
          open
        </span>
        <span className="flex items-center gap-1">
          <kbd className="px-1.5 py-0.5 bg-muted/60 rounded text-[10px] font-mono">⌘↵</kbd>
          new tab
        </span>
        <span className="flex items-center gap-1 ml-auto">
          <kbd className="px-1.5 py-0.5 bg-muted/60 rounded text-[10px] font-mono">esc</kbd>
          close
        </span>
      </div>
    </CommandDialog>
  );
}
