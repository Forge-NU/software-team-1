import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./supabase";
import { PUSH_TOKEN_STORAGE_KEY } from "./pushTokens";

/**
 * Requests notification permission and registers
 * the current device's Expo push token.
 */
export async function registerPushToken(): Promise<void> {
    if (Platform.OS !== "ios" && Platform.OS !== "android") {
        throw new Error("Push notifications are unavailable on this platform.");
    }

    if (!Device.isDevice) {
        throw new Error("Use a physical device for push notifications.");
    }

    if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync("default", {
            name: "Saved spot updates",
            importance: Notifications.AndroidImportance.DEFAULT,
        });
    }

    // Check whether notification permission has already been granted.
    const { status: existingStatus } = await Notifications
        .getPermissionsAsync();

    let finalStatus = existingStatus;

    // Request permission if necessary.
    if (existingStatus !== "granted") {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
    }

    if (finalStatus !== "granted") {
        throw new Error("Notification permission was not granted.");
    }

    const projectId = Constants.expoConfig?.extra?.eas?.projectId ??
        Constants.easConfig?.projectId;

    if (!projectId) {
        throw new Error("Expo project ID is missing.");
    }

    // Generate the Expo token for this device.
    const { data: token } = await Notifications.getExpoPushTokenAsync({
        projectId,
    });

    // Identify the signed-in user.
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError) throw userError;

    if (!user) {
        throw new Error("You must sign in to register notifications.");
    }

    // Register or refresh the token in Supabase.
    const { error } = await supabase
        .from("push_token")
        .upsert(
            {
                user_id: user.id,
                expo_push_token: token,
                platform: Platform.OS,
                updated_at: new Date().toISOString(),
            },
            {
                onConflict: "user_id,expo_push_token",
            },
        );

    if (error) throw error;

    // Save the registered token locally so signing out
    // only removes this device's token.
    await AsyncStorage.setItem(PUSH_TOKEN_STORAGE_KEY, token);
}
