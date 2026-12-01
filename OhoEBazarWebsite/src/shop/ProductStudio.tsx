import {
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  Box,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  ImageOff,
  RotateCcw,
} from "lucide-react";
import { photo } from "./api";
import "./productStudio.css";

type ProductStudioProps = {
  name: string;
  images: string[];
  index: number;
  onSelect: (index: number) => void;
  children: ReactNode;
};

const tiltLimit = 32;
function clampTilt(angle: number) {
  return Math.max(-tiltLimit, Math.min(tiltLimit, Math.round(angle)));
}

function PhotoPrint({ src, name }: { src: string; name: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <span className="ohoGallery-missing">
      <ImageOff size={26} aria-hidden="true" />
      Photo unavailable
    </span>
  ) : (
    <img
      src={photo(src)}
      alt={name}
      onError={() => setFailed(true)}
      draggable={false}
    />
  );
}

export default function ProductStudio({
  name,
  images,
  index,
  onSelect,
  children,
}: ProductStudioProps) {
  const [spatial, setSpatial] = useState(false);
  const [tilt, setTilt] = useState(0);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const full = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ id: number; x: number; tilt: number } | null>(null);
  const active = Math.min(Math.max(index, 0), images.length - 1);
  const selected = images[active];
  if (!selected)
    // Same frame and an invisible tools row while photos are unknown, so the details below do not jump when they load.
    return (
      <section className="productStudio ohoGallery" aria-label={name + " product photos"}>
        <div className="ohoGallery-frame">{children}</div>
        <div className="ohoGallery-tools" aria-hidden="true" style={{ visibility: "hidden" }}>
          <div className="viewModes ohoGallery-modes">
            <button type="button" tabIndex={-1}>
              Photo &amp; zoom
            </button>
          </div>
        </div>
      </section>
    );

  function move(by: number) {
    setTilt(0);
    onSelect((active + by + images.length) % images.length);
  }

  function beginDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    drag.current = { id: event.pointerId, x: event.clientX, tilt };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function dragPhoto(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    const delta =
      (event.clientX - start.x) / Math.max(1, event.currentTarget.clientWidth);
    setTilt(clampTilt(start.tilt + delta * 110));
  }

  return (
    <section
      className="productStudio ohoGallery"
      aria-label={name + " product photos"}
    >
      <div
        className="ohoGallery-frame"
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchStart.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const start = touchStart.current;
          touchStart.current = null;
          if (spatial || !start || images.length < 2) return;
          const t = e.changedTouches[0],
            dx = t.clientX - start.x;
          if (
            Math.abs(dx) > 55 &&
            Math.abs(dx) > Math.abs(t.clientY - start.y) * 1.6
          )
            move(dx < 0 ? 1 : -1);
        }}
      >
        {spatial ? (
          <div
            className="ohoGallery-stage"
            onPointerDown={beginDrag}
            onPointerMove={dragPhoto}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
          >
            <div className="ohoGallery-floor" aria-hidden="true" />
            <div
              className="galleryOrbit ohoGallery-print"
              style={{ "--oho-tilt": tilt + "deg" } as CSSProperties}
            >
              <PhotoPrint key={selected} src={selected} name={name} />
            </div>
          </div>
        ) : (
          children
        )}
        {images.length > 1 && (
          <span
            className="ohoGallery-count"
            aria-live="polite"
            aria-atomic="true"
          >
            <ImageIcon size={13} aria-hidden="true" />
            {active + 1} / {images.length}
          </span>
        )}
      </div>
      <div className="ohoGallery-tools">
        <div
          className="viewModes ohoGallery-modes"
          role="group"
          aria-label="Product view"
        >
          <button
            type="button"
            aria-pressed={!spatial}
            onClick={() => setSpatial(false)}
          >
            <ImageIcon size={15} aria-hidden="true" />
            Photo &amp; zoom
          </button>
          <button
            type="button"
            aria-pressed={spatial}
            onClick={() => setSpatial(true)}
          >
            <Box size={16} aria-hidden="true" />
            3D gallery
          </button>
          <button type="button" onClick={() => full.current?.showModal()}>
            Full screen
          </button>
        </div>
        {images.length > 1 && (
          <div
            className="ohoGallery-nav"
            role="group"
            aria-label="Gallery navigation"
          >
            <button
              type="button"
              aria-label="Previous product photo"
              onClick={() => move(-1)}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              aria-label="Next product photo"
              onClick={() => move(1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </div>
      <dialog
        className="fullProductPhoto"
        ref={full}
        aria-label={name + " full-screen photo"}
      >
        <button type="button" onClick={() => full.current?.close()}>
          Close photo
        </button>
        <PhotoPrint key={selected} src={selected} name={name} />
        {images.length > 1 && (
          <div>
            <button type="button" onClick={() => move(-1)}>
              Previous
            </button>
            <button type="button" onClick={() => move(1)}>
              Next
            </button>
          </div>
        )}
      </dialog>
      {spatial && (
        <div className="ohoGallery-adjust">
          <label>
            Photo tilt
            <input
              type="range"
              min={-tiltLimit}
              max={tiltLimit}
              value={tilt}
              aria-label="Photo tilt"
              aria-valuetext={
                tilt === 0
                  ? "Centered"
                  : Math.abs(tilt) + " degrees " + (tilt < 0 ? "left" : "right")
              }
              onChange={(e) => setTilt(Number(e.target.value))}
            />
          </label>
          <button
            type="button"
            disabled={tilt === 0}
            aria-label="Reset viewing angle"
            onClick={() => setTilt(0)}
          >
            <RotateCcw size={16} aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}
