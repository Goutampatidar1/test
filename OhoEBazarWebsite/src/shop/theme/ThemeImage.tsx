import { useState, type ImgHTMLAttributes } from "react";
import { photo } from "../api";

type ImageBackground = "light" | "full" | "transparent" | "unknown";
type ImageProps = ImgHTMLAttributes<HTMLImageElement> & {
  whiteBackground?: boolean;
  backgroundMode?: "auto" | "light" | "full";
};
const backgrounds = new Map<string, ImageBackground>();

function imageBackground(image: HTMLImageElement): ImageBackground {
  try {
    // Inspect only pixels from the displayed image. Images that cannot be read
    // safely (for example, a host without CORS) keep their original colours.
    const size = 20, canvas = document.createElement("canvas");
    canvas.width = size; canvas.height = size;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return "unknown";
    context.drawImage(image, 0, 0, size, size);
    const { data } = context.getImageData(0, 0, size, size);
    let samples = 0, light = 0, transparent = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (x !== 0 && y !== 0 && x !== size - 1 && y !== size - 1) continue;
      const offset = (y * size + x) * 4;
      const red = data[offset], green = data[offset + 1], blue = data[offset + 2], alpha = data[offset + 3];
      samples++;
      if (alpha < 32) transparent++;
      if (alpha > 240 && Math.min(red, green, blue) >= 232 && Math.max(red, green, blue) - Math.min(red, green, blue) <= 20) light++;
    }
    if (transparent / samples >= .15) return "transparent";
    return light / samples >= .85 ? "light" : "full";
  } catch { return "unknown"; }
}

export default function ThemeImage({ src, alt = "", whiteBackground, backgroundMode, className = "", ...props }: ImageProps) {
  const [status, setStatus] = useState({ src, failed: false, plain: false, background: "unknown" as ImageBackground });
  const state = status.src === src ? status : { src, failed: false, plain: false, background: "unknown" as ImageBackground };
  const { failed, plain } = state;
  const classify = whiteBackground || backgroundMode !== undefined;
  const background = backgroundMode && backgroundMode !== "auto" ? backgroundMode : (src && backgrounds.get(src)) || state.background;
  const blend = classify && background === "light";
  if (!src || failed) return <span className="ohoImageMissing" role={alt ? "img" : undefined} aria-label={alt || undefined}><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M18 31h64v55H18zM33 31v-7a17 17 0 0 1 34 0v7" fill="none" stroke="currentColor" strokeWidth="4" /><path d="M35 46a15 15 0 0 0 30 0" fill="none" stroke="currentColor" strokeWidth="4" /></svg></span>;
  return <img {...props} key={src + String(plain)} crossOrigin={classify && !plain ? (props.crossOrigin ?? "anonymous") : props.crossOrigin} src={src.startsWith("/images/") ? src : photo(src)} alt={alt} className={`${className}${blend ? " whiteBackground" : ""}`} data-image-background={classify ? background : undefined} data-image-fit={classify ? (background === "light" || background === "transparent" ? "contain" : "cover") : undefined} draggable={false} onError={event => {
    if (classify && !plain && !props.crossOrigin) setStatus({ ...state, plain: true });
    else { setStatus({ ...state, failed: true }); props.onError?.(event); }
  }} onLoad={event => {
    props.onLoad?.(event);
    if (!classify || (backgroundMode && backgroundMode !== "auto")) return;
    const cached = backgrounds.get(src);
    if (cached) { setStatus({ ...state, background: cached }); return; }
    const detected = imageBackground(event.currentTarget);
    // An unreadable image might be readable in another context, so only cache
    // successful classifications. Bound the cache for long catalogue sessions.
    if (detected !== "unknown") {
      if (backgrounds.size >= 256) backgrounds.delete(backgrounds.keys().next().value!);
      backgrounds.set(src, detected);
    }
    setStatus({ ...state, background: detected });
  }} />;
}
