import { Image, View } from 'react-native';

/** The Spotted mascot (peeking blue puppy) on its tile. Asset: assets/Peeking Blue Puppy Sticker.png */
export function BrandMark() {
  return (
    <View
      className="h-[72px] w-[72px] items-center justify-center rounded-xxl bg-primaryLight"
      accessible
      accessibilityRole="image"
      accessibilityLabel="Spotted logo"
    >
      <Image source={require('../../assets/Peeking Blue Puppy Sticker.png')} style={{ width: 56, height: 40 }} resizeMode="contain" />
    </View>
  );
}
