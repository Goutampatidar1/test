import { useEffect, useRef, useState } from "react";
import "./banner-crop.css";

export function BannerImageCrop({ file, spec, onCancel, onApply }) {
  const dialogRef = useRef(null);
  const stageRef = useRef(null);
  const drag = useRef(null);
  const [image, setImage] = useState(null);
  const [selection, setSelection] = useState(null);
  const [error, setError] = useState("");
  const [applying, setApplying] = useState(false);
  const { recommendedWidth: width, recommendedHeight: height } = spec;
  const ratio = width / height;
  function initialSelection(source) {
    const cropWidth = Math.min(source.naturalWidth, source.naturalHeight * ratio);
    const cropHeight = cropWidth / ratio;
    return { x: (source.naturalWidth - cropWidth) / 2, y: (source.naturalHeight - cropHeight) / 2, width: cropWidth, height: cropHeight };
  }
  useEffect(() => {
    const dialog = dialogRef.current;
    const previous = document.activeElement;
    dialog.showModal();
    return () => { dialog.close(); previous?.focus?.(); };
  }, []);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    const source = new Image();
    source.onload = () => { setImage(source); setSelection(initialSelection(source)); };
    source.onerror = () => setError("Could not read this image. Choose another file.");
    source.src = url;
    return () => { source.onload = null; source.onerror = null; URL.revokeObjectURL(url); };
  }, [file, ratio]);
  function start(event, corner = "move") {
    if (applying || !selection) return;
    event.preventDefault(); event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { clientX: event.clientX, clientY: event.clientY, selection, corner };
  }
  function move(event) {
    const current = drag.current;
    if (!current || !image) return;
    const bounds = stageRef.current.getBoundingClientRect();
    const dx = (event.clientX - current.clientX) * image.naturalWidth / bounds.width;
    const dy = (event.clientY - current.clientY) * image.naturalHeight / bounds.height;
    const crop = current.selection;
    if (current.corner === "move") {
      setSelection({ ...crop, x: Math.max(0, Math.min(image.naturalWidth - crop.width, crop.x + dx)), y: Math.max(0, Math.min(image.naturalHeight - crop.height, crop.y + dy)) });
      return;
    }
    const left = current.corner.includes("w"), top = current.corner.includes("n");
    const anchorX = left ? crop.x + crop.width : crop.x;
    const anchorY = top ? crop.y + crop.height : crop.y;
    const maxWidth = Math.min(left ? anchorX : image.naturalWidth - anchorX, (top ? anchorY : image.naturalHeight - anchorY) * ratio);
    const change = Math.abs(dx) >= Math.abs(dy * ratio) ? (left ? -dx : dx) : (top ? -dy : dy) * ratio;
    const nextWidth = Math.min(maxWidth, Math.max(Math.min(40, maxWidth), crop.width + change));
    const nextHeight = nextWidth / ratio;
    setSelection({ x: left ? anchorX - nextWidth : anchorX, y: top ? anchorY - nextHeight : anchorY, width: nextWidth, height: nextHeight });
  }
  function applyCrop() {
    if (!image || !selection) return;
    setApplying(true);
    const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d");
    context.imageSmoothingEnabled = true; context.imageSmoothingQuality = "high";
    context.drawImage(image, selection.x, selection.y, selection.width, selection.height, 0, 0, width, height);
    canvas.toBlob(blob => {
      if (blob) onApply(new File([blob], `${file.name.replace(/\.[^.]+$/, "")}-cropped.png`, { type: "image/png" }));
      else { setError("Could not save the crop. Please try again."); setApplying(false); }
    }, "image/png");
  }
  return <dialog ref={dialogRef} className="basicBannerCrop" aria-label="Crop banner image" onCancel={event => { event.preventDefault(); if (!applying) onCancel(); }}>
    <header><h2>Crop banner image</h2><p>Drag the box to move it. Drag a corner to resize. Output: {width} x {height} px.</p></header>
    {image && selection && <div className="basicBannerCropStage" ref={stageRef} style={{ aspectRatio: `${image.naturalWidth} / ${image.naturalHeight}`, width: `min(100%, ${Math.min(640, 420 * image.naturalWidth / image.naturalHeight)}px)` }}>
      <img src={image.src} alt="Original banner" draggable={false} />
      <div className="basicBannerCropSelection" role="group" aria-label="Crop selection" tabIndex={0}
        style={{ left: `${selection.x / image.naturalWidth * 100}%`, top: `${selection.y / image.naturalHeight * 100}%`, width: `${selection.width / image.naturalWidth * 100}%`, height: `${selection.height / image.naturalHeight * 100}%` }}
        onPointerDown={event => start(event)} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        onKeyDown={event => {
          const offset = event.shiftKey ? 10 : 1;
          if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
          event.preventDefault();
          setSelection(crop => ({ ...crop, x: Math.max(0, Math.min(image.naturalWidth - crop.width, crop.x + (event.key === "ArrowRight" ? offset : event.key === "ArrowLeft" ? -offset : 0))), y: Math.max(0, Math.min(image.naturalHeight - crop.height, crop.y + (event.key === "ArrowDown" ? offset : event.key === "ArrowUp" ? -offset : 0))) }));
        }}>
        <span className="basicBannerCropGrid" aria-hidden="true" />
        {["nw", "ne", "sw", "se"].map(corner => <button key={corner} type="button" className={`basicBannerCropHandle ${corner}`} aria-label={`Resize crop ${corner}`} disabled={applying} onPointerDown={event => start(event, corner)} onPointerMove={move} onPointerUp={event => { event.stopPropagation(); drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onKeyDown={event => {
          if (!["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"].includes(event.key)) return;
          event.preventDefault(); event.stopPropagation();
          const grow = event.key === "ArrowUp" || event.key === "ArrowRight";
          const nextWidth = Math.max(Math.min(40, selection.width), Math.min(image.naturalWidth - selection.x, (image.naturalHeight - selection.y) * ratio, selection.width + (grow ? 10 : -10)));
          setSelection({ ...selection, width: nextWidth, height: nextWidth / ratio });
        }} />)}
      </div>
    </div>}
    {error && <p role="alert">{error}</p>}
    <footer><button type="button" className="btn btn--ghost" disabled={!image || applying} onClick={() => setSelection(initialSelection(image))}>Reset</button><button type="button" className="btn btn--ghost" disabled={applying} onClick={onCancel}>Cancel</button><button type="button" className="btn btn--primary" disabled={!selection || applying} onClick={applyCrop}>{applying ? "Saving..." : "Use cropped image"}</button></footer>
  </dialog>;
}
