# `SECURITY_GUARD.md` — Complete Application Security & Validation Gateway

## 1. System Objective
This document outlines the strict validation and security blueprints enforced by our Autonomous Security Guard layer. It acts as an absolute gateway between external inputs (including frontend state updates, client payloads, and third-party integrations like Notion MCP) and our backend systems (FastAPI & Supabase infrastructure).

---

## 2. Core Security & Validation Pillars

### A. Dynamic Input Validation (The Third-Party Data Fix)
* **Zero Silent Drops:** No incoming payload from internal channels or external integrations (like Notion MCP) is allowed to enter processing layers without structural checks.
* **Format Enclosure:** The gateway intercepts incoming JSON shapes, matches them against strict data schemas (Zod/Pydantic contracts), and dynamically translates mismatched structures instead of letting the application throw unhandled `500 Internal Server Errors`.

### B. State Modification & Origin Safety (Anti-Tampering)
* **Anti-CSRF Verification:** Every non-idempotent state modification request (POST, PUT, DELETE, PATCH) must carry a valid cryptographic anti-CSRF token verified against safe origin domains to eliminate Cross-Site Request Forgery vectors.
* **Session Integrity Hooks:** Enforce runtime JWT signature parsing. Sessions are bounded by strict ephemeral token expiration thresholds to minimize exposure windows if client state elements are compromised.

### C. Injection & Data Integrity Defenses
* **Input Sanitization (XSS Defense):** All incoming string streams are aggressively stripped of active executable tags (e.g., `<script>` hooks) at the gateway layer before persisting into database memory.
* **Parametric Processing:** Absolute isolation of runtime database commands. Direct query construction using raw variable concatenation is blocked to completely negate SQL/NoSQL Injection vulnerabilities. Supabase Row-Level Security (RLS) contexts must be active on downstream transactions.

---

## 3. Threat Assessment & Execution Protocol