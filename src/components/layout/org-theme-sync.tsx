"use client";

import { useTheme } from "next-themes";
import { useEffect } from "react";

interface OrgThemeSyncProps {
  orgSlug: string;
}

const DARK_THEME_ORGS = ["ai-labs"];

export function OrgThemeSync({ orgSlug }: OrgThemeSyncProps) {
  const { setTheme } = useTheme();

  useEffect(() => {
    if (DARK_THEME_ORGS.includes(orgSlug)) {
      setTheme("dark");
    } else {
      setTheme("light");
    }
  }, [orgSlug, setTheme]);

  return null;
}
