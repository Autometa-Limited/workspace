import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { getCurrentUser } from "@/lib/actions/user";
import { createAdminClient } from "@/lib/supabase/admin";

// Ask-AI endpoint — backs the "Ask AI" dialog (ask-ai-dialog.tsx) and the
// template generator (create-template-dialog.tsx). Both POST { question } and
// read { answer } back. Two modes:
//   • default     → workspace knowledge assistant; answers grounded in the
//                   caller's org (databases, recent pages, people).
//   • "template"  → returns GitHub-flavoured Markdown the editor parses into
//                   BlockNote blocks (editor.tryParseMarkdownToBlocks).
// Requires ANTHROPIC_API_KEY in the environment (.env.local + Vercel).

export const runtime = "nodejs";

const MODEL = "claude-opus-4-8";

interface AskAiBody {
  question?: string;
  pageTitle?: string;
  pageId?: string;
  mode?: "template" | string;
}

// Pull a small, org-scoped snapshot so the assistant can actually answer
// "what databases exist?" / "who is on the team?" instead of guessing.
// Best-effort: any failure here degrades to an answer without that context
// rather than failing the whole request.
async function buildWorkspaceContext(orgId: string): Promise<string> {
  try {
    const admin = createAdminClient();
    const [dbs, pages, people] = await Promise.all([
      admin
        .from("workspace_databases")
        .select("title")
        .eq("org_id", orgId)
        .eq("is_archived", false)
        .limit(100),
      admin
        .from("workspace_pages")
        .select("title")
        .eq("org_id", orgId)
        .eq("page_type", "page")
        .eq("is_archived", false)
        .order("updated_at", { ascending: false })
        .limit(60),
      admin
        .from("people")
        .select("name, job_title, role")
        .eq("org_id", orgId)
        .limit(100),
    ]);

    const dbList = (dbs.data ?? [])
      .map((d) => (d.title as string) || "Untitled")
      .filter(Boolean);
    const pageList = (pages.data ?? [])
      .map((p) => (p.title as string) || "Untitled")
      .filter(Boolean);
    const peopleList = (people.data ?? [])
      .map((p) => {
        const name = (p.name as string) || "Unknown";
        const title = (p.job_title as string) || (p.role as string) || "";
        return title ? `${name} (${title})` : name;
      })
      .filter(Boolean);

    const sections: string[] = [];
    if (dbList.length)
      sections.push(`Databases (${dbList.length}):\n- ${dbList.join("\n- ")}`);
    if (pageList.length)
      sections.push(
        `Recent pages (${pageList.length}):\n- ${pageList.join("\n- ")}`,
      );
    if (peopleList.length)
      sections.push(
        `People (${peopleList.length}):\n- ${peopleList.join("\n- ")}`,
      );
    return sections.join("\n\n");
  } catch (err) {
    console.error("[ask-ai] context fetch failed:", err);
    return "";
  }
}

export async function POST(request: Request) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "AI is not configured on the server. Set ANTHROPIC_API_KEY in the environment.",
      },
      { status: 500 },
    );
  }

  let body: AskAiBody;
  try {
    body = (await request.json()) as AskAiBody;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const question = body.question?.trim();
  if (!question) {
    return NextResponse.json({ error: "Question is required" }, { status: 400 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const isTemplate = body.mode === "template";

  let system: string;
  if (isTemplate) {
    system = [
      "You generate page templates for a Notion-style workspace.",
      "Output ONLY GitHub-flavoured Markdown for the template body — no preamble, no explanation, no code fences around the whole thing.",
      "Use headings (#, ##), bullet and numbered lists, checkboxes (- [ ]), tables, and bold/italic where they help structure the template.",
      "Leave placeholders the user fills in (e.g. _Owner_, _Date_, [Add details]).",
      "Keep it practical and ready to use.",
    ].join(" ");
  } else {
    const context = await buildWorkspaceContext(user.org_id);
    system = [
      `You are the AI assistant for the "${user.org_name}" workspace — a Notion-style knowledge and project workspace.`,
      body.pageTitle ? `The user is currently on the page "${body.pageTitle}".` : "",
      "Answer the user's question helpfully and concisely in GitHub-flavoured Markdown.",
      "Respond directly with the answer — no preamble, no meta-commentary about your reasoning.",
      "When the question is about workspace contents (databases, pages, team), ground your answer in the workspace context below and do not invent items that aren't listed.",
      context
        ? `\n\n--- Workspace context ---\n${context}`
        : "\n\n(No workspace context was available.)",
    ]
      .filter(Boolean)
      .join(" ");
  }

  try {
    const client = new Anthropic({ apiKey });
    const message = await client.messages.create({
      model: MODEL,
      max_tokens: isTemplate ? 4000 : 2000,
      system,
      messages: [{ role: "user", content: question }],
    });

    const answer = message.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();

    if (!answer) {
      return NextResponse.json(
        { error: "The AI returned an empty response. Try rewording." },
        { status: 502 },
      );
    }

    return NextResponse.json({ answer });
  } catch (err) {
    console.error("[ask-ai] generation failed:", err);
    const status = err instanceof Anthropic.APIError ? err.status || 502 : 502;
    return NextResponse.json(
      { error: "Failed to generate a response. Please try again." },
      { status },
    );
  }
}
