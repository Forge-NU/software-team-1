import React, { useCallback, useEffect, useState } from "react";
import {
  ActionSheetIOS,
  Alert,
  AppState,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useProfile } from "../context/ProfileContext";
import { createStyles, layout, radius, spacing, typography, useColors } from "../theme";
import { signOut, summarizePreferences } from "../lib/profile";
import {
  getLocationPermission,
  LocationPermission,
  openAppSettings,
} from "../lib/locationPermisson";
import {
  getPreferredMapApp,
  MAP_CHOICES,
  MapChoice,
  setPreferredMapApp,
} from "../lib/openDirections";
import { registerPushToken } from "../lib/notifications";

export interface SettingsScreenProps {
  onOpenPreferences: () => void;
}

// Device state, not account data, so it can outlive the screen (and a sign out) to avoid a flash on return
let lastLocationPermission: LocationPermission | null = null;

const LOCATION_SUBTITLES: Record<LocationPermission, string> = {
  precise: "While using the app · Manage in device settings",
  approximate: "Approximate, while using the app · Manage in device settings",
  denied: "Not allowed · Manage in device settings",
  blocked: "Off · Turn on in device settings",
};

function Row(
  { title, subtitle, onPress }: {
    title: string;
    subtitle: string;
    onPress?: () => void;
  },
) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      style={[styles.card, styles.row]}
      onPress={onPress}
      disabled={!onPress}
    >
      <View style={styles.flex}>
        <Text style={styles.itemTitle}>{title}</Text>
        <Text style={styles.itemSub}>{subtitle}</Text>
      </View>
      <Feather name="chevron-right" size={20} color={colors.primary} />
    </Pressable>
  );
}

export default function SettingsScreen(
  { onOpenPreferences }: SettingsScreenProps,
) {
  const colors = useColors();
  const styles = useStyles();
  // Preferences live in ProfileContext so the last loaded values show right away on return
  const { profile, preferences, refreshPreferences, savePreferences, setPrivate } =
    useProfile();
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const prefsLoaded = preferences !== null;
  const [prefsError, setPrefsError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [locationPermission, setLocationPermission] = useState<
    LocationPermission | null
  >(lastLocationPermission);

  // Refreshes in the background; whatever is already shown stays until the new values arrive
  const loadPreferences = useCallback(async () => {
    try {
      await refreshPreferences();
      setPrefsError(false);
    } catch (err) {
      console.error("Failed to load preferences", err);
      setPrefsError(true);
    }
  }, [refreshPreferences]);

  const loadLocationPermission = useCallback(async () => {
    try {
      lastLocationPermission = await getLocationPermission();
      setLocationPermission(lastLocationPermission);
    } catch (err) {
      console.error("Failed to read location permission", err);
    }
  }, []);

  // iOS only: Android hands directions to the device's default map app
  const [mapApp, setMapApp] = useState<MapChoice | null | undefined>(undefined);

  const loadMapApp = useCallback(
    async () => setMapApp(await getPreferredMapApp()),
    [],
  );

  // Reload when coming back from the Study preferences screen, or after picking a map app from a spot
  useFocusEffect(
    useCallback(() => {
      loadPreferences();
      loadLocationPermission();
      loadMapApp();
    }, [loadPreferences, loadLocationPermission, loadMapApp]),
  );

  // Only updates the row once the choice is saved, so it never shows something that didn't stick
  const chooseMapApp = () => {
    const choices = Object.keys(MAP_CHOICES) as MapChoice[];
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: "Select your default map app",
        message: "This will be used when you tap Get directions on a spot.",
        options: [...Object.values(MAP_CHOICES), "Cancel"],
        cancelButtonIndex: choices.length,
      },
      (index) => {
        const choice = choices[index];
        if (!choice) return;
        setPreferredMapApp(choice)
          .then(() => setMapApp(choice))
          .catch((err) => {
            console.error("Failed to save map app", err);
            Alert.alert("Couldn't save your choice", "Please try again.");
          });
      },
    );
  };

  const mapAppSubtitle = mapApp === undefined
    ? "Loading…"
    : mapApp
    ? MAP_CHOICES[mapApp]
    : "Not set · You’ll be asked on first use";

  // Returning from device settings doesn't refocus the screen, so watch the app state too
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") loadLocationPermission();
    });
    return () => sub.remove();
  }, [loadLocationPermission]);

  // savePreferences flips the switch right away and flips it back if the save fails
  const toggleSavedSpotAlerts = async (value: boolean) => {
    setSaving(true);

    try {
      // Only enable notifications if registration succeeds.
      if (value) {
        await registerPushToken();
      }

      await savePreferences({ notifySavedUpdates: value });
    } catch (err) {
      console.error("Failed to save notification setting", err);
      Alert.alert(
        "Couldn't update notifications",
        err instanceof Error ? err.message : "Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  // setPrivate flips the switch right away and flips it back if the save fails
  const togglePrivate = async (value: boolean) => {
    setSavingPrivacy(true);
    try {
      await setPrivate(value);
    } catch (err) {
      console.error("Failed to save privacy setting", err);
      Alert.alert("Couldn't update your privacy", "Please try again.");
    } finally {
      setSavingPrivacy(false);
    }
  };

  // Ending the session is enough: the auth gate in app/_layout.tsx then shows sign in
  const confirmSignOut = () => {
    Alert.alert("Sign out of Spotted?", undefined, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign out",
        style: "destructive",
        onPress: async () => {
          try {
            await signOut();
          } catch {
            Alert.alert("Couldn't sign out", "Check your connection and try again.");
          }
        },
      },
    ]);
  };

  const alertsOn = preferences?.notifySavedUpdates ?? false;

  const preferencesSubtitle = preferences
    ? summarizePreferences(preferences) ?? "Not set"
    : prefsError
    ? "Couldn't load"
    : "Loading…";

  return (
    <View style={styles.screen}>
      {/* Starts below the glass header (iOS 26) but scrolls up under it */}
      <ScrollView
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
      >
        <Text style={styles.section}>Notifications</Text>
        <View style={[styles.card, styles.notifCard]}>
          <View style={styles.toggleRow}>
            <View style={styles.toggleText}>
              <Text style={styles.itemTitle}>Saved spot updates</Text>
              <Text style={styles.itemSub}>
                Notify me when a saved spot gets a new report.
              </Text>
            </View>
            <Switch
              value={alertsOn}
              onValueChange={toggleSavedSpotAlerts}
              disabled={!prefsLoaded || saving}
              trackColor={{ true: colors.primaryDark, false: colors.border }}
              ios_backgroundColor={colors.border}
              accessibilityLabel="Saved spot updates"
            />
          </View>
        </View>

        <Text style={styles.section}>Personalization</Text>
        <View style={styles.stack}>
          <Row
            title="Study preferences"
            subtitle={preferencesSubtitle}
            onPress={onOpenPreferences}
          />
          {Platform.OS === "ios" && (
            <Row
              title="Default map app"
              subtitle={mapAppSubtitle}
              onPress={chooseMapApp}
            />
          )}
        </View>

        <Text style={styles.section}>Privacy and account</Text>
        <View style={styles.stack}>
          <View style={[styles.card, styles.notifCard]}>
            <View style={styles.toggleRow}>
              <View style={styles.toggleText}>
                <Text style={styles.itemTitle}>Private profile</Text>
                <Text style={styles.itemSub}>
                  Only your name, picture and About Me are visible. People need to be your friend to see your posts.
                </Text>
              </View>
              <Switch
                value={profile?.isPrivate ?? false}
                onValueChange={togglePrivate}
                disabled={!profile || savingPrivacy}
                trackColor={{ true: colors.primaryDark, false: colors.border }}
                ios_backgroundColor={colors.border}
                accessibilityLabel="Private profile"
              />
            </View>
          </View>
          <Row
            title="Location permission"
            subtitle={locationPermission
              ? LOCATION_SUBTITLES[locationPermission]
              : "Manage in device settings"}
            onPress={openAppSettings}
          />
          <Row
            title="School email"
            subtitle={profile?.email ?? "No email on file"}
          />
        </View>

        <Pressable
          style={[styles.card, styles.signOut]}
          onPress={confirmSignOut}
          accessibilityRole="button"
        >
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: {
    paddingHorizontal: layout.screenPaddingHorizontal,
    paddingBottom: spacing.xl,
  },
  stack: { gap: spacing.sm },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xl,
    shadowColor: colors.shadow,
    shadowOpacity: 0.05,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  section: {
    ...typography.title,
    color: colors.textPrimary,
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },

  notifCard: { padding: spacing.md },
  toggleRow: { flexDirection: "row", alignItems: "center" },
  toggleText: { flex: 1, paddingRight: spacing.sm },
  itemTitle: { ...typography.heading, color: colors.textPrimary },
  itemSub: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    marginTop: spacing.xxs,
  },

  signOut: { marginTop: spacing.xl, paddingVertical: spacing.md, alignItems: "center" },
  signOutText: { ...typography.bodyStrong, color: colors.danger },

  row: { flexDirection: "row", alignItems: "center", padding: spacing.md },
}));
