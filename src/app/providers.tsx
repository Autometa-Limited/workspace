"use client";

import { ThemeProvider } from "next-themes";
import { TooltipProvider } from "@/components/ui/tooltip";
import { GlobalLoadingProvider } from "@/components/ui/global-loading-bar";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      disableTransitionOnChange
    >
      <GlobalLoadingProvider>
        <TooltipProvider>{children}</TooltipProvider>
      </GlobalLoadingProvider>
    </ThemeProvider>
  );
}
