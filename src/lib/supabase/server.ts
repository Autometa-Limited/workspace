import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing sessions.
          }
        },
      },
    }
  );
}

// Admin client bypasses RLS - no cookies needed
export async function createAdminClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}

// Set the current actor for audit logging when using admin client
// Call this before any database mutations to track who made the change
export async function setAuditActor(supabase: ReturnType<typeof createSupabaseClient>, personId: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (supabase.rpc as any)('set_audit_actor', { person_id: personId });
}

// Get current person ID from session
export async function getCurrentPersonId(): Promise<string | null> {
  try {
    const sessionClient = await createClient();
    const { data: { user } } = await sessionClient.auth.getUser();

    if (!user) return null;

    const supabase = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const { data: person } = await supabase
      .from('people')
      .select('id')
      .eq('auth_user_id', user.id)
      .single();

    return person?.id || null;
  } catch {
    return null;
  }
}

// Update the most recent activity log entry with the correct actor
// Call this after mutations to attribute the change to the correct user
export async function updateActivityActor(entityType: string, entityId: string, personId: string) {
  const supabase = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  // Find the most recent activity log entry for this entity and update actor
  await supabase
    .from('activity_log')
    .update({ actor_id: personId })
    .eq('entity_type', entityType)
    .eq('entity_id', entityId)
    .is('actor_id', null)
    .order('created_at', { ascending: false })
    .limit(1);
}

// Create admin client with helper to update actor after mutations
// Returns both the client and a function to call after mutations
export async function createAdminClientWithActor() {
  const supabase = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );

  // Get current person ID upfront
  const personId = await getCurrentPersonId();

  // Attach personId to the client for later use
  (supabase as ReturnType<typeof createSupabaseClient> & { _currentPersonId?: string | null })._currentPersonId = personId;

  return supabase;
}

// Helper to update actor after a mutation
export async function setActorForEntity(entityType: string, entityId: string) {
  const personId = await getCurrentPersonId();
  if (personId) {
    await updateActivityActor(entityType, entityId, personId);
  }
}
