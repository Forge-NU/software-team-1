import { useState } from "react";
import { Modal, View } from "react-native";

import { Button, Text, TextField } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import { useProfile } from "@/context/ProfileContext";
import { MAX_NAME_LENGTH } from "@/lib/profile";
import { createStyles, radius, spacing } from "@/theme";

export function DisplayNamePrompt() {
  const styles = useStyles();
  const { session } = useAuth();
  const { profile, loading, setDisplayName } = useProfile();
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const userId = session?.user.id;

  const visible = Boolean(
    userId &&
      profile?.userId === userId &&
      !loading &&
      profile?.displayName === "Student" &&
      dismissed !== userId,
  );

  console.log("DisplayNamePrompt debug:", {
    userId,
    profileUserId: profile?.userId,
    displayName: profile?.displayName,
    loading,
    dismissed,
    visible,
  });

  const dismiss = () => {
    if (userId) setDismissed(userId);
    setName("");
    setError("");
  };

  const save = async () => {
    setSaving(true);
    setError("");

    try {
      await setDisplayName(name);
      dismiss();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not save your name. Try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!saving) dismiss();
      }}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text variant="title">
            Choose your display name
          </Text>

          <Text variant="body" color="textSecondary">
            We removed email-based names to protect student privacy. Choose a
            name for your public posts.
          </Text>

          <TextField
            label="Display name"
            placeholder="Display name"
            value={name}
            onChangeText={setName}
            maxLength={MAX_NAME_LENGTH}
            editable={!saving}
            error={error}
          />

          <Button
            label="Save name"
            variant="primary"
            onPress={save}
            loading={saving}
            disabled={!name.trim()}
          />

          <Button
            label="Later"
            variant="outline"
            onPress={dismiss}
            disabled={saving}
          />
        </View>
      </View>
    </Modal>
  );
}

const useStyles = createStyles((colors) => ({
  overlay: {
    flex: 1,
    justifyContent: "center",
    padding: spacing.xl,
    backgroundColor: `${colors.shadow}88`,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.md,
  },
}));
