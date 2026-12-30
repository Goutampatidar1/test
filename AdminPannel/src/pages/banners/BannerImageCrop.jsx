import { useEffect, useRef, useState } from "react";

export function BannerImageCrop({ file, spec, onCancel, onApply }) {
  const dialogRef = useRef(null);
  const canvasRef = useRef(null);
  const [image, setImage] = useState(null);
  const [mode, setMode] = useState("crop");
  const drag = useRef(null);
  const [zoom, setZoom] = useState(1);
  const [horizontal, setHorizontal] = useState(50);
  const [vertical, setVertical] = useState(50);
  const [error, setError] = useState("");
  const [applying, setApplying] = useState(false);
  const { recommendedWidth: width, recommendedHeight: height } = spec;

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const source = new Image();
    source.onload = () => setImage(source);
    source.onerror = () => setError("Could not read this image. Choose another file.");
    source.src = url;
    return () => {
      source.onload = null;
      source.onerror = null;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    if (!image) return;
    const scale = (mode === "fit" ? Math.min(width / image.naturalWidth, height / image.naturalHeight) : Math.max(width / image.naturalWidth, height / image.naturalHeight)) * zoom;
    const drawnWidth = image.naturalWidth * scale;
    const drawnHeight = image.naturalHeight * scale;
    const context = canvasRef.current.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, (width - drawnWidth) * horizontal / 100, (height - drawnHeight) * vertical / 100, drawnWidth, drawnHeight);
  }, [image, width, height, zoom, horizontal, vertical, mode]);

  function reset(nextMode = mode) { setMode(nextMode); setZoom(1); setHorizontal(50); setVertical(50); }
  function move(event) {
    if (!drag.current || !image) return;
    const bounds = canvasRef.current.getBoundingClientRect();
    const scale = (mode === "fit" ? Math.min(width / image.naturalWidth, height / image.naturalHeight) : Math.max(width / image.naturalWidth, height / image.naturalHeight)) * zoom;
    const dx = width - image.naturalWidth * scale;
    const dy = height - image.naturalHeight * scale;
    const clamp = value => Math.max(0, Math.min(100, value));
    if (Math.abs(dx) > .1) setHorizontal(clamp(drag.current.horizontal + (event.clientX - drag.current.x) * width / bounds.width / dx * 100));
    if (Math.abs(dy) > .1) setVertical(clamp(drag.current.vertical + (event.clientY - drag.current.y) * height / bounds.height / dy * 100));
  }

  function applyCrop() {
    setApplying(true);
    canvasRef.current.toBlob((blob) => {
      if (blob) {
        const name = file.name.replace(/\.[^.]+$/, "");
        onApply(new File([blob], `${name}-cropped.png`, { type: "image/png" }));
      } else {
        setError("Could not export the crop. Try again or choose another image.");
        setApplying(false);
      }
    }, "image/png");
  }

  return (
    <dialog
      ref={dialogRef}
      className="page-card"
      aria-label="Crop banner image"
      onCancel={(event) => {
        event.preventDefault();
        if (!applying) onCancel();
      }}
      style={{ width: "min(760px, calc(100% - 32px))", maxHeight: "calc(100dvh - 32px)", overflowY: "auto", padding: "clamp(16px, 3vw, 28px)" }}
    >
      <h2 className="page-card__title">Crop banner image</h2>
      <p>Output: {width} x {height} pixels. The preview below is exactly what will be saved.</p>
      <div role="group" aria-label="Image fit" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <button type="button" className={"btn " + (mode === "fit" ? "btn--primary" : "btn--ghost")} aria-pressed={mode === "fit"} disabled={applying} onClick={() => reset("fit")}>Fit whole image (adds padding)</button>
        <button type="button" className={"btn " + (mode === "crop" ? "btn--primary" : "btn--ghost")} aria-pressed={mode === "crop"} disabled={applying} onClick={() => reset("crop")}>Fill and crop</button>
      </div>
      <p style={{ fontSize: 13 }}>{mode === "fit" ? "This option adds white padding to the saved image when its shape differs from 1200 x 840. Choose Fill and crop for an edge-to-edge banner." : "No added white space. Drag the image or use the sliders to position the crop. For all artwork to remain visible without padding, upload an original designed at 1200 x 840."}</p>
      {image && (image.naturalWidth < width || image.naturalHeight < height) && <p role="status" style={{ color: "#875b21", fontSize: 13 }}>Source: {image.naturalWidth} x {image.naturalHeight} px. A larger original is recommended; exporting at a larger size cannot add detail.</p>}
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        aria-label="Cropped banner preview"
        onPointerDown={event => {
          if (applying) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY, horizontal, vertical };
        }}
        onPointerMove={move}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
        style={{ display: image ? "block" : "none", width: "100%", height: "auto", maxHeight: "45dvh", objectFit: "contain", background: "#eee", cursor: "grab", touchAction: "none", border: "1px solid #d9d9d9", borderRadius: 8 }}
      />
      {error ? <p role="alert">{error}</p> : null}
      {image ? (
        <fieldset disabled={applying} style={{ display: "grid", gap: 8, marginTop: 12 }}>
          <label className="user-field">Zoom
            <input type="range" min="1" max="4" step="0.01" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
          </label>
          <label className="user-field">Horizontal position
            <input type="range" min="0" max="100" value={horizontal} onChange={(e) => setHorizontal(Number(e.target.value))} />
          </label>
          <label className="user-field">Vertical position
            <input type="range" min="0" max="100" value={vertical} onChange={(e) => setVertical(Number(e.target.value))} />
          </label>
        </fieldset>
      ) : null}
      <div className="user-form__actions" style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 18 }}>
        <button type="button" className="btn btn--ghost" disabled={applying} onClick={() => reset()}>Reset position</button>
        <button type="button" className="btn btn--ghost" disabled={applying} onClick={onCancel}>Cancel</button>
        <button type="button" className="btn btn--primary" disabled={!image || applying} onClick={applyCrop}>Use cropped image</button>
      </div>
    </dialog>
  );
}
