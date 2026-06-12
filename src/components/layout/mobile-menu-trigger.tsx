"use client";

import { useState } from "react";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Sidebar } from "./sidebar";
import { useMobileNav } from "@/contexts/mobile-nav-context";

export function MobileMenuTrigger() {
  const [open, setOpen] = useState(false);
  const sidebarProps = useMobileNav();

  // Don't render if not within org context (e.g., /docs pages)
  if (!sidebarProps) {
    return null;
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden shrink-0 -ml-2"
        >
          <Menu className="h-5 w-5" />
          <span className="sr-only">Toggle menu</span>
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="p-0 w-[280px] sm:w-72">
        <div onClick={() => setOpen(false)} className="h-full">
          <Sidebar {...sidebarProps} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
