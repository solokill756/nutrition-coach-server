import {
  BadRequestException, Body, Controller, Get, Injectable, Param, PipeTransform, Post, Put, Req,
  UploadedFiles, UseGuards, UseInterceptors,
} from "@nestjs/common";
import { FilesInterceptor } from "@nestjs/platform-express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { resolveClientDateKey } from "../common/date/calendar-day-bounds";
import { getRequestTzOffsetMinutes } from "../common/date/request-tz-offset";
import { photoUploadOptions, requirePhoto, type UploadedPhoto } from "../common/http/photo-file";
import { CreateLabelDto, SaveLabelDto, SetKindDto } from "./dto/save-label.dto";
import { FoodLabelsService } from "./food-labels.service";
import { LabelReaderService } from "./label-reader.service";

const MAX_PHOTOS = 3;

@Injectable()
class FoodIdPipe implements PipeTransform<unknown, number> {
  transform(value: unknown): number {
    const id = typeof value === "string" && /^[1-9]\d*$/.test(value) ? Number(value) : NaN;
    if (!Number.isSafeInteger(id)) throw new BadRequestException("The food id is not valid.");
    return id;
  }
}

@Controller("api/food-labels")
@UseGuards(JwtAuthGuard)
export class FoodLabelsController {
  constructor(
    private readonly foodLabels: FoodLabelsService,
    private readonly reader: LabelReaderService,
  ) {}

  @Post("read")
  @UseInterceptors(FilesInterceptor("files", MAX_PHOTOS, {
    limits: { ...photoUploadOptions.limits, files: MAX_PHOTOS },
  }))
  async read(@Req() req: any, @UploadedFiles() files?: UploadedPhoto[]) {
    // Every photo is checked before the read is counted: an invalid one must not cost a read.
    const images = (files?.length ? files : [undefined]).map((file) => {
      const { data, mimeType } = requirePhoto(file);
      return { base64: data.toString("base64"), mimeType };
    });
    const userId = req.user?.id ?? req.user?.userId;
    await this.foodLabels.claimRead(userId, resolveClientDateKey(undefined, getRequestTzOffsetMinutes(req)));
    return this.reader.read(images);
  }

  /** Asks no AI and does not count as a read. */
  @Get("barcode/:code")
  async findByBarcode(@Req() req: any, @Param("code") code: string) {
    return this.foodLabels.findByBarcode(req.user?.id ?? req.user?.userId, code);
  }

  /** The caller's own label, also of a food without a barcode. */
  @Get(":foodId")
  async findOwn(@Req() req: any, @Param("foodId", FoodIdPipe) foodId: unknown) {
    return this.foodLabels.findOwn(req.user?.id ?? req.user?.userId, foodId as number);
  }

  @Post()
  async create(@Req() req: any, @Body() input: CreateLabelDto) {
    const userId = req.user?.id ?? req.user?.userId;
    return this.foodLabels.create(userId, input);
  }

  @Put(":foodId")
  async update(
    @Req() req: any,
    // Declared unknown, so that the global ValidationPipe leaves the raw text for FoodIdPipe to check.
    @Param("foodId", FoodIdPipe) foodId: unknown,
    @Body() input: SaveLabelDto,
  ) {
    const userId = req.user?.id ?? req.user?.userId;
    return this.foodLabels.save(userId, input, foodId as number);
  }

  @Put(":foodId/kind")
  async setKind(@Req() req: any, @Param("foodId", FoodIdPipe) foodId: unknown, @Body() { kind }: SetKindDto) {
    return this.foodLabels.setKind(req.user?.id ?? req.user?.userId, foodId as number, kind);
  }
}
