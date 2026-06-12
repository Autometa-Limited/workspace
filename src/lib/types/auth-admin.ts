/**
 * Auth admin constants shared between server actions and pages.
 * Lives outside the "use server" boundary so non-async constants
 * (like the admin email gate) don't trip Next.js's server-actions
 * check.
 */

export const AUTH_ADMIN_EMAIL = "maryam@autometa.dev";
