import Image from "next/image";
import { ApStamp } from "./brand/marks";
import { photoSrc } from "@/lib/photos";

// A menu photo filling its box -- or, for an item without one yet, a calm
// cream panel with the AP stamp instead of a broken image.
export default function FoodPhoto({
  src,
  alt,
  sizes,
  priority = false,
  className = "",
}: {
  src: string | null | undefined;
  alt: string;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  const url = photoSrc(src);
  if (!url) {
    return (
      <div className={`flex items-center justify-center bg-cream-deep ${className}`} aria-hidden>
        <ApStamp className="h-1/2 max-h-24 -rotate-6 text-brand/25" />
      </div>
    );
  }
  return (
    <div className={`relative overflow-hidden bg-cream-deep ${className}`}>
      <Image src={url} alt={alt} fill sizes={sizes} priority={priority} className="object-cover" />
    </div>
  );
}
