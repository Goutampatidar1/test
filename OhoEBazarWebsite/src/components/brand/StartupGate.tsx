import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import StartupLoader from "./StartupLoader";

/** Finish the supplied logo animation, then hold its final frame briefly. */
export default function StartupGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const started = useRef(false);
  const playbackReady = useCallback(() => {
    if (started.current) return;
    started.current = true;
    clearTimeout(timer.current);
    // Escape a broken/stalled stream without cutting off healthy playback.
    timer.current = setTimeout(() => setReady(true), 20000);
  }, []);
  const playbackComplete = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setReady(true), 600);
  }, []);
  const fallback = useCallback(() => {
    started.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setReady(true), 2000);
  }, []);
  useEffect(() => {
    if (!started.current) timer.current = setTimeout(() => setReady(true), 5000);
    return () => { clearTimeout(timer.current); started.current = false; };
  }, []);
  return <>
    <div inert={!ready} style={{ visibility: ready ? "visible" : "hidden" }}>{children}</div>
    {!ready && <div className="ohoStartupOverlay" style={{ position: "fixed", inset: 0, zIndex: 10000, overflow: "auto" }}><StartupLoader onPlaybackReady={playbackReady} onPlaybackComplete={playbackComplete} onFallback={fallback} /></div>}
  </>;
}
