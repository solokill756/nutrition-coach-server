import { BadRequestException } from "@nestjs/common";
import { join } from "node:path";

/** Photos uploaded to this server, in one folder per user id. */
export const photosRoot = join(process.cwd(), "storage", "photos");

export const photoUploadOptions = {
  limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 0 },
};

export const photoMimeTypes = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
} as const;

export type UploadedPhoto = { buffer: Buffer };

type Extension = keyof typeof photoMimeTypes;

function photoExtension(data: Buffer): Extension | undefined {
  if (data.length < 12) return undefined;
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "jpg";
  if (data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "png";
  if (data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (data.toString("ascii", 4, 8) === "ftyp") {
    const brand = data.toString("ascii", 8, 12);
    if (["heic", "heix", "hevc", "hevx"].includes(brand)) return "heic";
    if (["mif1", "msf1"].includes(brand)) return "heif";
  }
  return undefined;
}

export function requirePhoto(file: UploadedPhoto | undefined) {
  if (!file) throw new BadRequestException("Choose a photo first.");
  const data = file.buffer;
  const extension = photoExtension(data);
  if (!extension) throw new BadRequestException("Choose a JPEG, PNG, WebP or HEIC photo.");
  return { data, extension, mimeType: photoMimeTypes[extension] };
}
