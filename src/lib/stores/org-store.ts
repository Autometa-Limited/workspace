"use server";

import { cookies } from "next/headers";

const SELECTED_ORG_COOKIE = "selected_org_id";
const SELECTED_ORG_SLUG_COOKIE = "selected_org_slug";

export async function getSelectedOrgId(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(SELECTED_ORG_COOKIE)?.value || null;
}

export async function getSelectedOrgSlug(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(SELECTED_ORG_SLUG_COOKIE)?.value || null;
}

export async function setSelectedOrgId(orgId: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SELECTED_ORG_COOKIE, orgId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365, // 1 year
    path: "/",
  });
}

export async function setSelectedOrgSlug(slug: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SELECTED_ORG_SLUG_COOKIE, slug, {
    httpOnly: false, // Need this readable by middleware
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365, // 1 year
    path: "/",
  });
}

export async function clearSelectedOrgId(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SELECTED_ORG_COOKIE);
  cookieStore.delete(SELECTED_ORG_SLUG_COOKIE);
}
