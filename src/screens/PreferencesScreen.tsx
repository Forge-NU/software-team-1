import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { FormMessage } from '@/components/FormMessage';
import { Button, Screen, Text } from '@/components/ui';
import { ATMOSPHERE_NOISE_LEVEL, type AmenityId as Amenity } from '@/constants/lookups';
import { useProfile } from '@/context/ProfileContext';
import { getPreferences } from '@/lib/profile';
import { useColors } from '@/theme';

type Atmosphere = keyof typeof ATMOSPHERE_NOISE_LEVEL;
type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
type StudyStyle = 'solo' | 'group' | 'mix';
type CrowdPreference = 'quiet' | 'buzz' | 'busy';

// Same wording and icons as the Explore filters, so the two screens feel like one app
const ATMOSPHERE_OPTIONS: { value: Atmosphere; label: string; icon: IconName }[] = [
  { value: 'quiet', label: 'Quiet', icon: 'volume-low' },
  { value: 'moderate', label: 'Moderate', icon: 'volume-medium' },
  { value: 'social', label: 'Loud', icon: 'volume-high' },
];

const AMENITY_OPTIONS: { value: Amenity; label: string; icon: IconName }[] = [
  { value: 'outlets', label: 'Outlets', icon: 'power-plug-outline' },
  { value: 'wifi', label: 'Wi-Fi', icon: 'wifi' },
  { value: 'whiteboards', label: 'Whiteboards', icon: 'presentation' },
  { value: 'food_drinks', label: 'Food & drinks', icon: 'food-fork-drink' },
];

const STUDY_STYLE_OPTIONS: { value: StudyStyle; label: string; icon: IconName }[] = [
  { value: 'solo', label: 'Solo', icon: 'account-outline' },
  { value: 'group', label: 'With others', icon: 'account-group-outline' },
  { value: 'mix', label: 'A mix of both', icon: 'account-multiple-outline' },
];

const CROWD_OPTIONS: { value: CrowdPreference; label: string }[] = [
  { value: 'quiet', label: 'Quiet' },
  { value: 'buzz', label: 'A little buzz' },
  { value: 'busy', label: 'Busy' },
];

/** The atmosphere option for a saved noise level, or null if it isn't one of them */
function atmosphereFor(noiseLevel: number | null): Atmosphere | null {
  const match = ATMOSPHERE_OPTIONS.find((option) => ATMOSPHERE_NOISE_LEVEL[option.value] === noiseLevel);
  return match?.value ?? null;
}

/**
 * Figma "Preferences" frame (Hi-Fis). Opened once after sign up (app/preferences.tsx, full screen)
 * and later from Settings (app/(tabs)/profile/preferences.tsx, in the Profile tab).
 */
export default function PreferencesScreen({ showSkip = true }: { showSkip?: boolean } = {}) {
  const router = useRouter();
  // Saving through ProfileContext updates the copy Explore ranks with (B-25)
  const { savePreferences } = useProfile();
  const [atmosphere, setAtmosphere] = useState<Atmosphere | null>(null);
  // Not saved yet: there are no columns for these, so they only shape this screen for now
  const [studyStyle, setStudyStyle] = useState<StudyStyle | null>(null);
  const [crowd, setCrowd] = useState<CrowdPreference | null>(null);
  const [amenities, setAmenities] = useState<Amenity[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  // Pre-fill what's already saved, so opening this from Settings doesn't wipe it on Save
  useEffect(() => {
    let active = true;
    getPreferences()
      .then((saved) => {
        if (!active) return;
        setAtmosphere(atmosphereFor(saved.preferredNoise));
        setAmenities(saved.preferredAmenities);
      })
      .catch(() => {}) // Nothing to show; start blank
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const done = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const toggleAmenity = (value: Amenity) =>
    setAmenities((current) => (current.includes(value) ? current.filter((a) => a !== value) : [...current, value]));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      // Leaves the notification setting alone; that lives in Settings
      await savePreferences({
        preferredNoise: atmosphere ? ATMOSPHERE_NOISE_LEVEL[atmosphere] : null,
        preferredAmenities: amenities,
      });
      done();
    } catch {
      setError('Your preferences weren’t saved. Try again, or skip for now.');
    } finally {
      setSaving(false);
    }
  };

  return (
    // The title comes from the native stack header, set by each route
    <Screen scroll padBottom contentClassName="gap-lg pb-xl">
      <View className="-mx-gutter gap-xs bg-primaryLight px-gutter py-xl">
        <Text variant="title" accessibilityRole="header">
          Find your study vibe.
        </Text>
        <Text variant="bodySmall" color="textSecondary">
          Tell us what makes a spot feel just right. Optional. We’ll use this to rank suggestions, not hide other spots.
        </Text>
      </View>

      <Section icon="star-four-points" title="Your ideal atmosphere" hint="Pick the noise level you like.">
        <View className="flex-row flex-wrap gap-sm">
          {ATMOSPHERE_OPTIONS.map((option) => (
            <Tile
              key={option.value}
              label={option.label}
              icon={option.icon}
              kind="radio"
              selected={atmosphere === option.value}
              // Tapping the selected one again clears it, since this is optional
              onPress={() => setAtmosphere(atmosphere === option.value ? null : option.value)}
            />
          ))}
        </View>
      </Section>

      <Section icon="coffee-outline" title="Must-have amenities" hint="What do you need to get things done?">
        <View className="flex-row flex-wrap gap-sm">
          {AMENITY_OPTIONS.map((option) => (
            <Tile
              key={option.value}
              label={option.label}
              icon={option.icon}
              kind="checkbox"
              selected={amenities.includes(option.value)}
              onPress={() => toggleAmenity(option.value)}
            />
          ))}
        </View>
      </Section>

      <Section icon="account-group-outline" title="How do you usually study?">
        <View className="flex-row gap-sm">
          {STUDY_STYLE_OPTIONS.map((option) => (
            <Tile
              key={option.value}
              label={option.label}
              icon={option.icon}
              kind="radio"
              stacked
              selected={studyStyle === option.value}
              onPress={() => setStudyStyle(studyStyle === option.value ? null : option.value)}
            />
          ))}
        </View>
      </Section>

      <Section icon="chart-bar" title="Your ideal crowd level">
        <View className="flex-row overflow-hidden rounded-pill border border-border bg-surface">
          {CROWD_OPTIONS.map((option) => {
            const selected = crowd === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => setCrowd(selected ? null : option.value)}
                className={`min-h-[44px] flex-1 items-center justify-center active:opacity-80 ${
                  selected ? 'bg-primaryLight' : ''
                }`}
              >
                <Text variant={selected ? 'bodyStrong' : 'body'}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </Section>

      <View className="mt-auto gap-sm pt-md">
        <FormMessage message={error} tone="error" />
        <Button label={showSkip ? 'Save & explore' : 'Save'} onPress={save} loading={saving} disabled={!loaded} />
        {showSkip && <Button label="Skip for now" variant="outline" onPress={done} />}
        {showSkip && (
          <Text variant="caption" color="textSecondary" className="text-center">
            Change these any time in your profile.
          </Text>
        )}
      </View>
    </Screen>
  );
}

function Section({
  icon,
  title,
  hint,
  children,
}: {
  icon: IconName;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  const colors = useColors();
  return (
    <View className="gap-sm">
      <View className="gap-xxs">
        <View className="flex-row items-center gap-xs">
          <MaterialCommunityIcons name={icon} size={22} color={colors.primaryDark} />
          <Text variant="bodyStrong">{title}</Text>
        </View>
        {hint ? (
          <Text variant="bodySmall" color="textSecondary">
            {hint}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function Tile({
  label,
  icon,
  kind,
  selected,
  onPress,
  stacked = false,
}: {
  label: string;
  icon: IconName;
  kind: 'radio' | 'checkbox';
  selected: boolean;
  onPress: () => void;
  /** Icon above the label, for three tiles in a row */
  stacked?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole={kind}
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      onPress={onPress}
      className={`min-h-[56px] items-center justify-center gap-xxs rounded-xl border px-sm py-sm active:opacity-80 ${
        stacked ? 'flex-1' : 'min-w-[46%] flex-1 flex-row gap-sm'
      } ${selected ? 'border-primaryDark bg-primaryLight' : 'border-border bg-surface'}`}
    >
      <MaterialCommunityIcons name={icon} size={22} color={selected ? colors.primaryDark : colors.textSecondary} />
      <Text variant={selected ? 'bodyStrong' : 'body'} className={stacked ? 'text-center' : ''}>
        {label}
      </Text>
    </Pressable>
  );
}
