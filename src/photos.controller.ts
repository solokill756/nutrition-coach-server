import {
  BadRequestException, Controller, Get, Header, NotFoundException, Param, Post, Req,
  StreamableFile, UploadedFile, UseGuards, UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Request } from "express";
import { JwtAuthGuard } from "./auth/jwt-auth.guard";
import { photoMimeTypes, photoUploadOptions, requirePhoto, type UploadedPhoto } from "./common/http/photo-file";

const folders = ["avatar-images", "meal-images", "weight"];
const photoIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|heic|heif)$/;
const storage = join(process.cwd(), "storage", "photos");

@Controller("api/photos")
export class PhotosController {
  @Post(":folder")
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor("file", photoUploadOptions))
  async upload(
    @Param("folder") folder: string,
    @Req() request: Request & { user: { userId: number } },
    @UploadedFile() file?: UploadedPhoto,
  ) {
    if (!folders.includes(folder)) throw new BadRequestException("Unknown photo destination.");
    const { data, extension } = requirePhoto(file);
    const owner = String(request.user.userId);
    const directory = join(storage, owner);
    const filename = randomUUID() + "." + extension;
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, filename), data, { flag: "wx" });
    return { path: `api/photos/${owner}/${filename}` };
  }

  @Get(":owner/:filename")
  @Header("X-Content-Type-Options", "nosniff")
  @Header("Cache-Control", "private, max-age=86400")
  async download(@Param("owner") owner: string, @Param("filename") filename: string) {
    const match = photoIdPattern.exec(filename);
    if (!/^[1-9][0-9]*$/.test(owner) || !match) throw new NotFoundException();
    try {
      const data = await readFile(join(storage, owner, filename));
      return new StreamableFile(data, { type: photoMimeTypes[match[1] as keyof typeof photoMimeTypes] });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new NotFoundException();
      throw error;
    }
  }
}
