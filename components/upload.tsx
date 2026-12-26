"use client";

import { Camera, ImagePlus, LoaderCircle, X } from "lucide-react";
import { useRef, useState } from "react";
import { prepareImage } from "@/lib/client-images";
import { allowedImageTypes } from "@/lib/image-limits";

export type Photo = { file: Blob; url: string; name: string };

type Props = {
  id: string;
  label: string;
  disabled: boolean;
  photo?: Photo;
  sample?: { url: string; name: string };
  onPhoto: (photo?: Photo) => void;
  onPreparing: (preparing: boolean) => void;
};

export function Upload({ id, label, disabled, photo, sample, onPhoto, onPreparing }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const processing = useRef(false);
  const [preparing, setPreparing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const preview = sample ?? photo;

  async function select(file?: File) {
    if (!file || disabled || processing.current) return;
    processing.current = true;
    setError("");
    setPreparing(true);
    onPreparing(true);
    try {
      const prepared = await prepareImage(file);
      onPhoto({ file: prepared, url: URL.createObjectURL(prepared), name: file.name });
    } catch (error) {
      setError(error instanceof Error ? error.message : "This photo could not be prepared.");
    } finally {
      processing.current = false;
      setPreparing(false);
      onPreparing(false);
    }
  }

  return (
    <div className="field">
      <span id={`${id}-label`} className="field-title">{label}</span>
      <div className={`upload-zone${sample ? " has-sample" : ""}${dragging ? " is-dragging" : ""}`}
        onDragOver={(event) => { event.preventDefault(); if (!disabled) setDragging(true); }}
        onDragLeave={(event) => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (event.dataTransfer.files.length > 1) {
            if (!disabled) setError("Choose one photo for this field.");
            return;
          }
          void select(event.dataTransfer.files[0]);
        }}
      >
        <input tabIndex={-1} hidden ref={picker} type="file" accept={allowedImageTypes.join(",")}
          disabled={disabled || preparing}
          onChange={(event) => { void select(event.target.files?.[0]); event.target.value = ""; }} />
        <input tabIndex={-1} hidden ref={camera} type="file" accept="image/*" capture="environment"
          disabled={disabled || preparing}
          onChange={(event) => { void select(event.target.files?.[0]); event.target.value = ""; }} />
        <button className="upload-trigger" type="button" disabled={disabled || preparing}
          onClick={() => picker.current?.click()} aria-label={sample ? `Sample ${label.toLowerCase()}` : `Upload ${label.toLowerCase()}`}>
          {preview ? <img src={preview.url} className="upload-thumb" alt={sample?.name ?? ""} /> :
            <span className="upload-symbol">{preparing ? <LoaderCircle className="animate-spin" size={17} /> : <ImagePlus size={17} />}</span>}
          <span className="upload-copy">
            <strong>{sample?.name ?? (preparing ? "Preparing photo…" : photo?.name || "Click to upload or drag and drop")}</strong>
            <span>{sample ? "Demo photo" : photo ? "Click to replace" : "JPG, PNG or WEBP · up to 20 MB"}</span>
          </span>
        </button>
        {!disabled && photo && <button type="button" className="icon-button upload-option" disabled={preparing}
          aria-label={`Remove ${label.toLowerCase()}`} onClick={() => { setError(""); onPhoto(); }}><X size={16} /></button>}
        {!disabled && !photo && <button type="button" className="icon-button upload-option camera-option" disabled={preparing}
          aria-label={`Take ${label.toLowerCase()}`} onClick={() => camera.current?.click()}><Camera size={16} /></button>}
      </div>
      {!sample && error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}
