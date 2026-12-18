"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/shared/ui/icon.tsx";
import styles from "./page.module.css";

/**
 * Calm looping background for the landing hero. Nothing is fetched beyond the poster until
 * the browser says motion is welcome: with reduced motion, Save-Data or a 2G link the poster stays.
 * A pause button stops it for good (WCAG 2.2.2: moving content can be paused).
 */
export function HeroVideo({ pause, play }: { pause: string; play: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [stopped, setStopped] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const element = video.current;
    // React attaches the ref before effects run: the guard only narrows the type.
    /* node:coverage ignore next */
    if (!element) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const connection = (
      navigator as {
        connection?: { saveData?: boolean; effectiveType?: string };
      }
    ).connection;
    // Save-Data or a 2G-class link: the poster is enough.
    const light =
      connection?.saveData === true ||
      /2g/.test(connection?.effectiveType ?? "");
    const sync = () => {
      if (stopped || reduced.matches || light) element.pause();
      else element.play().catch(() => {}); // autoplay refused: poster stays
    };
    sync();
    reduced.addEventListener("change", sync);
    return () => reduced.removeEventListener("change", sync);
  }, [stopped]);

  return (
    <>
      <video
        ref={video}
        className={styles.video}
        muted
        loop
        playsInline
        preload="none"
        aria-hidden="true"
        tabIndex={-1}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        data-playing={playing}
      >
        {/* Portrait screens see only a centre strip of the 16:9 video: a cropped, lighter file. */}
        <source
          src="/media/palm-portrait.mp4"
          type="video/mp4"
          media="(max-aspect-ratio: 1/1)"
        />
        <source src="/media/palm.mp4" type="video/mp4" />
      </video>
      {(playing || stopped) && (
        <button
          type="button"
          className={styles.videoToggle}
          aria-label={playing ? pause : play}
          title={playing ? pause : play}
          onClick={() => setStopped(playing)}
        >
          <Icon name={playing ? "pause" : "play"} size={18} />
        </button>
      )}
    </>
  );
}
