import { compressedLimit, isImageType, uploadLimit } from "./image-limits";

export async function prepareImage(file: File) {
  if (!isImageType(file.type)) throw new Error("Choose a JPG, PNG or WebP image.");
  if (file.size > uploadLimit) throw new Error("Choose an image under 20 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error("This photo could not be opened."); });
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser could not prepare the photo.");
    let edge = 1920;
    for (const quality of [0.9, 0.8, 0.7, 0.64]) {
      const ratio = Math.min(1, edge / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= compressedLimit) return blob;
      edge = Math.round(edge * 0.8);
    }
    throw new Error("This photo is too large to prepare. Try a smaller image.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
