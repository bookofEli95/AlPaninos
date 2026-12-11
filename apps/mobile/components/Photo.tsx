import { useEffect, useMemo, useState } from 'react';
import { Image as ExpoImage, type ImageProps as ExpoImageProps } from 'expo-image';
import { cssInterop } from 'nativewind';
import { sizedPhoto } from '../lib/images';

// Lets className (NativeWind) style the photo, as it did a plain <Image>.
cssInterop(ExpoImage, { className: 'style' });

type Props = Omit<ExpoImageProps, 'source'> & {
  // The photo's address (a menu photo, a prize picture...); nothing shows
  // without one.
  uri: string | null | undefined;
  // How wide it's shown, in points -- picks the right-sized photo
  // (lib/images.ts).
  width: number;
  className?: string;
};

// A remote photo: a phone-sized copy from the website's image service,
// kept on the phone (memory and disk) so it shows instantly next time,
// fading in instead of popping. If the sized copy can't load, the original
// is used instead.
export default function Photo({ uri, width, contentFit = 'cover', transition = 180, ...rest }: Props) {
  const sized = useMemo(() => sizedPhoto(uri, width), [uri, width]);
  const [useOriginal, setUseOriginal] = useState(false);
  useEffect(() => setUseOriginal(false), [uri]);
  const src = useOriginal ? uri : sized;
  if (!src) return null;
  return (
    <ExpoImage
      {...rest}
      source={{ uri: src }}
      contentFit={contentFit}
      transition={transition}
      cachePolicy="memory-disk"
      recyclingKey={uri ?? undefined}
      onError={(e) => {
        if (!useOriginal && sized !== uri) setUseOriginal(true);
        rest.onError?.(e);
      }}
    />
  );
}
