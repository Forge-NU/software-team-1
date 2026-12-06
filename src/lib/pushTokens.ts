import { supabase } from "./supabase";

/**
 * Removes the signed-in user's registered push tokens.
 * Must run before signing out while RLS allows access.
 */
export async function removePushTokens(): Promise<void> {
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError) throw userError;
    if (!user) return;

    const { error } = await supabase
        .from("push_token")
        .delete()
        .eq("user_id", user.id);

    if (error) throw error;
}
