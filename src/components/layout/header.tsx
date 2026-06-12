"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { NotificationBell } from "./notification-bell";
import { LeaveToggle } from "./leave-toggle";
import { MobileMenuTrigger } from "./mobile-menu-trigger";
import { AgentDrawer } from "@/components/agent/agent-chat";
import { useOrgConfig } from "@/contexts/org-config-context";

interface HeaderProps {
  title: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  backHref?: string;
  // When false, the title is shown verbatim (skip alias resolution). Use for
  // dynamic titles like a specific record name that must never be aliased.
  aliasTitle?: boolean;
}

export function Header({
  title,
  children,
  actions,
  backHref,
  aliasTitle = true,
}: HeaderProps) {
  const { plural } = useOrgConfig();
  const display = aliasTitle ? plural(title) : title;
  return (
    <header className="sticky top-0 z-10 flex h-14 md:h-16 items-center gap-2 border-b bg-background/95 px-4 md:px-8 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      {/* Mobile menu trigger */}
      <MobileMenuTrigger />

      {backHref && (
        <Link
          href={backHref}
          className="p-2 -ml-2 rounded-md hover:bg-muted transition-colors"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
      )}
      <h1 className="text-lg md:text-2xl font-semibold truncate">{display}</h1>
      {children && <div className="flex items-center ml-2 sm:ml-4 md:ml-6">{children}</div>}
      <div className="flex items-center gap-1 md:gap-2 ml-auto shrink-0">
        <LeaveToggle />
        <AgentDrawer />
        <NotificationBell />
        {actions}
      </div>
    </header>
  );
}
