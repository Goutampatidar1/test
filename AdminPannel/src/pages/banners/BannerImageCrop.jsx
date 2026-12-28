import { useEffect, useRef, useState } from "react";

export function BannerImageCrop({ file, spec, onCancel, onApply }) {
  const dialogRef = useRef(null);
  const canvasRef = useRef(null);
  const [image, setImage] = useState(null);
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
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight) * zoom;
    const cropWidth = Math.min(image.naturalWidth, width / scale);
    const cropHeight = Math.min(image.naturalHeight, height / scale);
    const context = canvasRef.current.getContext("2d");
    context.clearRect(0, 0, width, height);
    context.drawImage(
      image,
      (image.naturalWidth - cropWidth) * horizontal / 100,
      (image.naturalHeight - cropHeight) * vertical / 100,
      cropWidth, cropHeight, 0, 0, width, height,
    );
  }, [image, width, height, zoom, horizontal, vertical]);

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
      style={{ width: "min(520px, calc(100% - 32px))" }}
    >
      <h2 className="page-card__title">Crop banner image</h2>
      <p>{width} × {height} px</p>
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        aria-label="Cropped banner preview"
        style={{ display: image ? "block" : "none", width: "100%", height: "auto" }}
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
      <div className="user-form__actions">
        <button type="button" className="btn btn--ghost" disabled={applying} onClick={onCancel}>Cancel</button>
        <button type="button" className="btn btn--primary" disabled={!image || applying} onClick={applyCrop}>Use cropped image</button>
      </div>
    </dialog>
  );
}
