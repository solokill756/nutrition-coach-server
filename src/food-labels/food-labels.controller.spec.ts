import { BadRequestException, HttpException } from "@nestjs/common";
import { FoodLabelsController } from "./food-labels.controller";
import type { FoodLabelsService } from "./food-labels.service";
import type { LabelReaderService } from "./label-reader.service";

const jpeg = (marker: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, marker, 0, 0, 0, 0, 0, 0, 0]);
const image = (marker: number) => ({ base64: jpeg(marker).toString("base64"), mimeType: "image/jpeg" });
const request = (tzOffset?: string): any => ({
  user: { userId: 7 }, headers: { "x-tz-offset-minutes": tzOffset },
});

function setup() {
  const labels = { claimRead: jest.fn(async () => undefined), save: jest.fn() };
  const reader = { read: jest.fn(async () => ({ nameJa: "おにぎり" })) };
  const controller = new FoodLabelsController(
    labels as unknown as FoodLabelsService, reader as unknown as LabelReaderService,
  );
  return { controller, labels, reader };
}

describe("FoodLabelsController.read", () => {
  afterEach(() => jest.useRealTimers());

  it.each([undefined, []])("asks for a photo without using up a read (files: %j)", async (files) => {
    const { controller, labels, reader } = setup();
    await expect(controller.read(request(), files)).rejects.toBeInstanceOf(BadRequestException);
    expect(labels.claimRead).not.toHaveBeenCalled();
    expect(reader.read).not.toHaveBeenCalled();
  });

  it("rejects a file that is not a photo, after a good one too, without using up a read", async () => {
    const { controller, labels, reader } = setup();
    const files = [{ buffer: jpeg(1) }, { buffer: Buffer.from("hello world!") }];
    await expect(controller.read(request(), files)).rejects.toBeInstanceOf(BadRequestException);
    expect(labels.claimRead).not.toHaveBeenCalled();
    expect(reader.read).not.toHaveBeenCalled();
  });

  it("counts one read on the client's day, then sends the photos to the reader", async () => {
    jest.useFakeTimers({ now: new Date("2026-12-27T20:00:00Z") });
    const { controller, labels, reader } = setup();

    await expect(controller.read(request("540"), [{ buffer: jpeg(1) }, { buffer: jpeg(2) }]))
      .resolves.toEqual({ nameJa: "おにぎり" });

    expect(labels.claimRead).toHaveBeenCalledTimes(1);
    expect(labels.claimRead).toHaveBeenCalledWith(7, "2026-12-28");
    expect(reader.read).toHaveBeenCalledWith([image(1), image(2)]);
  });

  it("does not call the AI when the daily limit is used up", async () => {
    const { controller, labels, reader } = setup();
    labels.claimRead.mockRejectedValueOnce(new HttpException("limit", 429));
    await expect(controller.read(request(), [{ buffer: jpeg(1) }])).rejects.toBeInstanceOf(HttpException);
    expect(reader.read).not.toHaveBeenCalled();
  });
});

describe("FoodLabelsController.findByBarcode", () => {
  it("looks for the caller without using up a read", async () => {
    const { controller, labels } = setup();
    const findByBarcode = jest.fn(async () => ({ foodId: 12 }));
    Object.assign(labels, { findByBarcode });
    await expect(controller.findByBarcode(request(), "4901930017310")).resolves.toEqual({ foodId: 12 });
    expect(findByBarcode).toHaveBeenCalledWith(7, "4901930017310");
    expect(labels.claimRead).not.toHaveBeenCalled();
  });
});
