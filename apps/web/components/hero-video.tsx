"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

// The food, moving: a short silent clip that loops behind the hero. Its
// first frame shows straight away (the poster) and stays put for anyone
// whose phone asks for less motion. A small button pauses or plays it.
export default function HeroVideo({ src, poster, buttonClassName = "" }: { src: string; poster: string; buttonClassName?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    // Phones only autoplay silent video; set it here too, since the muted
    // attribute isn't always in the page's HTML.
    v.muted = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    v.play()
      .then(() => setPlaying(true))
      .catch(() => setPlaying(false));
  }, []);

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) {
      v.play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false));
    } else {
      v.pause();
      setPlaying(false);
    }
  };

  return (
    <>
      <video ref={video} poster={poster} muted loop playsInline preload="auto" aria-hidden className="absolute inset-0 size-full object-cover">
        <source src={src} type="video/mp4" />
      </video>
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Pause the video" : "Play the video"}
        className={`absolute z-10 grid size-9 place-items-center rounded-full bg-black/35 text-white/90 ring-1 ring-white/20 backdrop-blur-sm transition-colors hover:bg-black/60 ${buttonClassName}`}
      >
        {playing ? <Pause className="size-4" fill="currentColor" aria-hidden /> : <Play className="size-4 translate-x-px" fill="currentColor" aria-hidden />}
      </button>
    </>
  );
}
