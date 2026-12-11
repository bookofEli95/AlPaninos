import { useEffect, useMemo, useState } from 'react';
import { Image as ExpoImage, type ImageProps as ExpoImageProps } from 'expo-image';
import { cssInterop } from 'nativewind';
import { sizedPhoto } from '../lib/images';

// Lets className (NativeWind) style the photo, as it did a plain <Image>.
cssInterop(ExpoImage, { className: 'style' });

type Props = Omit<ExpoImageProps, 'source'> & {
  // The photo's address (a menu photo, a prize picture...), or a picture
  // the app carries itself (require(...), e.g. lib/images.ts's AP_LOGO);
  // nothing shows without one.
  uri: string | number | null | undefined;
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
  const remote = typeof uri === 'string' ? uri : null;
  const sized = useMemo(() => sizedPhoto(remote, width), [remote, width]);
  const [useOriginal, setUseOriginal] = useState(false);
  useEffect(() => setUseOriginal(false), [uri]);
  // A picture in the app itself: shown as it is, straight away.
  if (typeof uri === 'number') {
    return <ExpoImage {...rest} source={uri} contentFit={contentFit} transition={0} />;
  }
  const src = useOriginal ? remote : sized;
  if (!src) return null;
  return (
    <ExpoImage
      {...rest}
      source={{ uri: src }}
      contentFit={contentFit}
      transition={transition}
      cachePolicy="memory-disk"
      recyclingKey={remote ?? undefined}
      onError={(e) => {
        if (!useOriginal && sized !== remote) setUseOriginal(true);
        rest.onError?.(e);
      }}
    />
  );
}
