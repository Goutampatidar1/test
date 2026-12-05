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
import { useStoreI18n } from "../i18n/LanguageProvider";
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
  const { translate } = useStoreI18n();
  const [failed, setFailed] = useState(false);
  return failed ? (
    <span className="ohoGallery-missing">
      <ImageOff size={26} aria-hidden="true" />
      {translate("Photo unavailable", "तस्वीर उपलब्ध नहीं है")}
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
  const { translate } = useStoreI18n();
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
      <section className="productStudio ohoGallery" aria-label={translate(name + " product photos", name + " की तस्वीरें")}>
        <div className="ohoGallery-frame">{children}</div>
        <div className="ohoGallery-tools" aria-hidden="true" style={{ visibility: "hidden" }}>
          <div className="viewModes ohoGallery-modes">
            <button type="button" tabIndex={-1}>
              {translate("Photo & zoom", "तस्वीर और ज़ूम")}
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
      aria-label={translate(name + " product photos", name + " की तस्वीरें")}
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
          aria-label={translate("Product view", "उत्पाद का दृश्य")}
        >
          <button
            type="button"
            aria-pressed={!spatial}
            onClick={() => setSpatial(false)}
          >
            <ImageIcon size={15} aria-hidden="true" />
            {translate("Photo & zoom", "तस्वीर और ज़ूम")}
          </button>
          <button
            type="button"
            aria-pressed={spatial}
            onClick={() => setSpatial(true)}
          >
            <Box size={16} aria-hidden="true" />
            {translate("3D gallery", "3D गैलरी")}
          </button>
          <button type="button" onClick={() => full.current?.showModal()}>
            {translate("Full screen", "पूरी स्क्रीन")}
          </button>
        </div>
        {images.length > 1 && (
          <div
            className="ohoGallery-nav"
            role="group"
            aria-label={translate("Gallery navigation", "गैलरी में आगे-पीछे जाएँ")}
          >
            <button
              type="button"
              aria-label={translate("Previous product photo", "उत्पाद की पिछली तस्वीर")}
              onClick={() => move(-1)}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              aria-label={translate("Next product photo", "उत्पाद की अगली तस्वीर")}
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
        aria-label={translate(name + " full-screen photo", name + " की पूरी स्क्रीन तस्वीर")}
      >
        <button type="button" onClick={() => full.current?.close()}>
          {translate("Close photo", "तस्वीर बंद करें")}
        </button>
        <PhotoPrint key={selected} src={selected} name={name} />
        {images.length > 1 && (
          <div>
            <button type="button" onClick={() => move(-1)}>
              {translate("Previous", "पिछली")}
            </button>
            <button type="button" onClick={() => move(1)}>
              {translate("Next", "अगली")}
            </button>
          </div>
        )}
      </dialog>
      {spatial && (
        <div className="ohoGallery-adjust">
          <label>
            {translate("Photo tilt", "तस्वीर का झुकाव")}
            <input
              type="range"
              min={-tiltLimit}
              max={tiltLimit}
              value={tilt}
              aria-label={translate("Photo tilt", "तस्वीर का झुकाव")}
              aria-valuetext={
                tilt === 0
                  ? translate("Centered", "केंद्र में")
                  : translate(Math.abs(tilt) + " degrees " + (tilt < 0 ? "left" : "right"), Math.abs(tilt) + " डिग्री " + (tilt < 0 ? "बाएँ" : "दाएँ"))
              }
              onChange={(e) => setTilt(Number(e.target.value))}
            />
          </label>
          <button
            type="button"
            disabled={tilt === 0}
            aria-label={translate("Reset viewing angle", "देखने का कोण रीसेट करें")}
            onClick={() => setTilt(0)}
          >
            <RotateCcw size={16} aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}
