import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Linking, Platform } from 'react-native';

import type { Location } from '../types/location';
import { formatAddress } from './spot';

export const MAP_CHOICE_KEY = 'preferredMapApp';

// 'ask' means the user chose "Ask every time" in Settings, so a pick from the prompt isn't saved
export const MAP_CHOICES = {
  apple: 'Apple Maps',
  google: 'Google Maps',
  ask: 'Ask every time',
} as const;

export type MapChoice = keyof typeof MAP_CHOICES;
type MapApp = Exclude<MapChoice, 'ask'>;

// The saved iOS choice, or null when the user hasn't chosen yet (the first prompt saves their pick)
export async function getPreferredMapApp(): Promise<MapChoice | null> {
  const saved = await AsyncStorage.getItem(MAP_CHOICE_KEY).catch(() => null);
  return saved && Object.hasOwn(MAP_CHOICES, saved) ? (saved as MapChoice) : null;
}

export const setPreferredMapApp = (choice: MapChoice) => AsyncStorage.setItem(MAP_CHOICE_KEY, choice);

export type DirectionsDestination = Pick<
  Location,
  'name' | 'latitude' | 'longitude' | 'address' | 'google_place_id'
>;

/**
 * Map links for a spot. Coordinates alone make the map app label the pin with the
 * surrounding area (e.g. "Downtown Crossing" instead of the cafe), so we send the
 * spot's name and street address when we have them, plus Google's place id.
 */
export function directionsUrls(spot: DirectionsDestination) {
  const coords = `${spot.latitude},${spot.longitude}`;
  const address = formatAddress(spot.address)?.full;
  const query = address ? `${spot.name}, ${address}` : null;
  const encode = encodeURIComponent;

  // sll biases Apple's search toward the spot, so a common name finds this branch
  const apple = query
    ? `http://maps.apple.com/?daddr=${encode(query)}&sll=${coords}&dirflg=w`
    : `http://maps.apple.com/?daddr=${coords}&dirflg=w`;

  // Without an address, coordinates are more reliable than searching the name alone
  const google =
    'https://www.google.com/maps/dir/?api=1' +
    `&destination=${encode(query ?? coords)}` +
    (spot.google_place_id ? `&destination_place_id=${encode(spot.google_place_id)}` : '') +
    '&travelmode=walking';

  // The pin stays on the exact coordinates, labeled with the spot's name
  const geo = `geo:0,0?q=${coords}(${encode(spot.name)})`;

  return { apple, google, geo };
}

// Opens walking directions to a spot in a map app.
export async function openDirections(spot: DirectionsDestination) {
  const { apple: appleUrl, google: googleUrl, geo: geoUrl } = directionsUrls(spot);

  if (Platform.OS === 'ios') {
  // IOS: First use prompts the user if they'd want Apple Maps or Google Maps directions,
  // and then all future uses will open in the preferred app (unless they chose "Ask every time")
    const urls: Record<MapApp, string> = { apple: appleUrl, google: googleUrl };
    const saved = await getPreferredMapApp();
    if (saved && saved !== 'ask') return Linking.openURL(urls[saved]);

    const choose = (app: MapApp) => {
      if (!saved) setPreferredMapApp(app).catch(() => {});
      return Linking.openURL(urls[app]);
    };

    Alert.alert(
      'Get directions',
      saved ? 'Choose a map app.' : 'Choose a default map app. You can change this later in Settings.',
      [
        { text: MAP_CHOICES.apple, onPress: () => choose('apple') },
        { text: MAP_CHOICES.google, onPress: () => choose('google') },
        { text: 'Cancel', style: 'cancel' },
      ],
    );
    return;
  }

  //Android: a geo: link opens the user's default map app
  return Linking.openURL(Platform.OS === 'android' ? geoUrl : googleUrl);
}
