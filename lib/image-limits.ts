export const allowedImageTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export const uploadLimit = 20 * 1024 * 1024;
export const compressedLimit = 1_800_000;
export const requestLimit = 3_700_000;
export const placementLimit = 350;

export function isImageType(type: string) {
  return allowedImageTypes.some((allowed) => allowed === type);
}
