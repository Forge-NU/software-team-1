import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./supabase";

export const PUSH_TOKEN_STORAGE_KEY = "spotted.pushToken";

/**
 * Removes only the current device's push token,
 * leaving other devices registered.
 */
export async function removePushTokens(): Promise<void> {
    const token = await AsyncStorage.getItem(
        PUSH_TOKEN_STORAGE_KEY,
    );

    if (!token) return;

    const { data: { session }, error: sessionError } = await supabase.auth
        .getSession();

    if (sessionError) throw sessionError;
    if (!session) return;

    const { error } = await supabase
        .from("push_token")
        .delete()
        .eq("user_id", session.user.id)
        .eq("expo_push_token", token);

    if (error) throw error;

    await AsyncStorage.removeItem(PUSH_TOKEN_STORAGE_KEY);
}
