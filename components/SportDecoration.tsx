import { useState } from 'react';
import { Image, View } from 'react-native';
import { getSportDecoration } from '../lib/sportDecoration';

interface Props {
  sport: string | null | undefined;
}

export function SportDecoration({ sport }: Props) {
  const deco = getSportDecoration(sport);
  const fallback = getSportDecoration(null);
  const [useFallback, setUseFallback] = useState(false);

  const src = useFallback ? fallback : deco;

  return (
    <View
      style={{
        position: 'absolute',
        top: 16,
        right: 16,
        width: src.size,
        height: src.size,
      }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Image
        source={src.image}
        style={{ width: src.size, height: src.size }}
        resizeMode="contain"
        onError={() => { if (!useFallback) setUseFallback(true); }}
      />
    </View>
  );
}
