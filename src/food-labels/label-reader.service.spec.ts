import {
  BadGatewayException, GatewayTimeoutException, HttpException, Logger, UnprocessableEntityException,
} from "@nestjs/common";
import type { GeminiVisionClient } from "../ollama/gemini-vision.client";
import { LABEL_PROMPT } from "./label-prompt";
import { LabelReaderService } from "./label-reader.service";
import { parseReading } from "./parse-reading";

const answer = JSON.stringify({ nameJa: "鮭おにぎり", nutrients: { calories: 180 }, ingredientsJa: "原材料名：米、鮭" });
const images = [{ base64: "SECRETPHOTO", mimeType: "image/jpeg" }];

describe("LabelReaderService", () => {
  const generateWithImages = jest.fn();
  const service = new LabelReaderService({ generateWithImages } as unknown as GeminiVisionClient);
  let logged: jest.SpyInstance[];

  beforeEach(() => {
    generateWithImages.mockReset();
    logged = (["log", "warn", "error"] as const).map((level) =>
      jest.spyOn(Logger.prototype, level).mockImplementation(() => undefined));
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const failure = () => service.read(images).then(
    () => { throw new Error("expected a rejection"); },
    (error: HttpException & { cause?: unknown }) => error,
  );
  const axiosError = (code: string) => Object.assign(new Error("request failed"), {
    code, config: { data: images[0].base64 },
  });

  it("returns the reading of the photos", async () => {
    generateWithImages.mockResolvedValue(answer);
    await expect(service.read(images)).resolves.toEqual(parseReading(answer));
    expect(generateWithImages).toHaveBeenCalledWith(LABEL_PROMPT, images, { timeoutMs: 45000 });
  });

  it("reports an unreadable answer", async () => {
    generateWithImages.mockResolvedValue("sorry");
    const error = await failure();
    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect(error.getResponse()).toMatchObject({ errorKey: "foodLabels.errors.unreadable" });
  });

  it("reports an AI failure without leaking the photos", async () => {
    generateWithImages.mockRejectedValue(axiosError("ERR_BAD_RESPONSE"));
    const error = await failure();
    expect(error).toBeInstanceOf(BadGatewayException);
    expect(error.getResponse()).toEqual({ errorKey: "foodLabels.errors.ai", message: expect.any(String) });
    expect(error.cause).toBeUndefined();
    const calls = logged.flatMap((spy) => spy.mock.calls);
    expect(calls).toHaveLength(1);
    expect(JSON.stringify(calls)).not.toContain(images[0].base64);
  });

  it.each(["ECONNABORTED", "ETIMEDOUT"])("reports a %s from the client as a timeout", async (code) => {
    generateWithImages.mockRejectedValue(axiosError(code));
    const error = await failure();
    expect(error).toBeInstanceOf(GatewayTimeoutException);
    expect(error.getResponse()).toEqual({ errorKey: "foodLabels.errors.timeout", message: expect.any(String) });
  });

  it("gives up after 45 seconds and ignores a later rejection", async () => {
    jest.useFakeTimers();
    let rejectCall!: (error: Error) => void;
    generateWithImages.mockReturnValue(new Promise((_, reject) => { rejectCall = reject; }));
    let error: HttpException | undefined;
    const done = failure().then((e) => { error = e; });

    await jest.advanceTimersByTimeAsync(44999);
    expect(error).toBeUndefined();
    await jest.advanceTimersByTimeAsync(1);
    await done;
    expect(error).toBeInstanceOf(GatewayTimeoutException);
    expect(error!.getResponse()).toMatchObject({ errorKey: "foodLabels.errors.timeout" });

    rejectCall(axiosError("ECONNABORTED"));
    await jest.advanceTimersByTimeAsync(0);
  });

  it("leaves no timer behind", async () => {
    jest.useFakeTimers();
    generateWithImages.mockResolvedValue(answer);
    await service.read(images);
    expect(jest.getTimerCount()).toBe(0);
  });
});
