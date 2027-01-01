import {
  BadGatewayException, GatewayTimeoutException, HttpException, Logger, UnprocessableEntityException,
} from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { createHash } from "crypto";
import type { GeminiVisionClient } from "../ollama/gemini-vision.client";
import { LABEL_PROMPT, LABEL_PROMPT_WITH_KIND } from "./label-prompt";
import { LabelReaderService } from "./label-reader.service";
import { parseReading } from "./parse-reading";

const answer = JSON.stringify({ nameJa: "鮭おにぎり", nutrients: { calories: 180 }, ingredientsJa: "原材料名：米、鮭" });
const images = [{ base64: "SECRETPHOTO", mimeType: "image/jpeg" }];

describe("LabelReaderService", () => {
  const generateWithImages = jest.fn();
  let setting: string | undefined;
  const config = { get: (key: string) => (key === "LABEL_KIND_GUESS" ? setting : undefined) } as unknown as ConfigService;
  const service = new LabelReaderService({ generateWithImages } as unknown as GeminiVisionClient, config);
  let logged: jest.SpyInstance[];

  beforeEach(() => {
    generateWithImages.mockReset();
    setting = undefined;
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

  const expectNoPhoto = (error: HttpException & { cause?: unknown }) => {
    expect(error.cause).toBeUndefined();
    expect(JSON.stringify([error, error.getResponse(), error.message])).not.toContain(images[0].base64);
    expect(JSON.stringify(logged.flatMap((spy) => spy.mock.calls))).not.toContain(images[0].base64);
  };

  it("returns the reading of the photos", async () => {
    generateWithImages.mockResolvedValue(answer);
    await expect(service.read(images)).resolves.toEqual({ ...parseReading(answer), kind: null });
    expect(generateWithImages).toHaveBeenCalledWith(LABEL_PROMPT, images, { timeoutMs: 45000 });
  });

  const guessing = (kind: unknown) => JSON.stringify({ ...JSON.parse(answer), kind });

  it.each([undefined, 5, { role: "unsure" }])("reads the label all the same when the guess is %j", async (kind) => {
    setting = "on";
    generateWithImages.mockResolvedValue(guessing(kind));
    await expect(service.read(images)).resolves.toEqual({ ...parseReading(answer), kind: null });
    expect(generateWithImages).toHaveBeenCalledTimes(1);
  });

  const KIND = { role: "starch", style: "rice", hasVegetables: false };

  it.each(["on", " ON ", "On\n"])("asks for the guess with LABEL_KIND_GUESS=%j, without a second call", async (value) => {
    setting = value;
    generateWithImages.mockResolvedValue(guessing(KIND));
    await expect(service.read(images)).resolves.toEqual({ ...parseReading(answer), kind: KIND });
    expect(generateWithImages.mock.calls).toEqual([[LABEL_PROMPT_WITH_KIND, images, { timeoutMs: 45000 }]]);
  });

  it.each([undefined, "", "off", "true", "1", "only"])("neither asks for a guess nor gives one with LABEL_KIND_GUESS=%j", async (value) => {
    setting = value;
    generateWithImages.mockResolvedValue(guessing(KIND));
    await expect(service.read(images)).resolves.toEqual({ ...parseReading(answer), kind: null });
    expect(generateWithImages.mock.calls).toEqual([[LABEL_PROMPT, images, { timeoutMs: 45000 }]]);
  });

  it("lets the caller decide instead of the setting", async () => {
    generateWithImages.mockResolvedValue(guessing(KIND));
    expect((await service.read(images, true)).kind).toEqual(KIND);
    setting = "on";
    expect((await service.read(images, false)).kind).toBeNull();
    expect(generateWithImages.mock.calls.map(([prompt]) => prompt)).toEqual([LABEL_PROMPT_WITH_KIND, LABEL_PROMPT]);
  });

  it("asks the backup model with the same prompt", async () => {
    setting = "on";
    generateWithImages.mockRejectedValueOnce(refusal(503)).mockResolvedValueOnce(guessing(KIND));
    expect((await service.read(images)).kind).toEqual(KIND);
    expect(generateWithImages.mock.calls.map(([prompt]) => prompt)).toEqual([LABEL_PROMPT_WITH_KIND, LABEL_PROMPT_WITH_KIND]);
  });

  // A changed prompt needs a new trial on real labels. The first text is the one from before the guess.
  it.each([
    ["without", LABEL_PROMPT, "b370b37ea3c939f459d4526ca48387b1ab42f0255cd73ee73b010d7bf4070dfc"],
    ["with", LABEL_PROMPT_WITH_KIND, "5dcba47015e93527c81302f0f342b53c0d7f7984baeb2ae6d8ce3bc3e0391c0c"],
  ])("keeps the prompt %s the guess as it is", (_which, prompt, hash) =>
    expect(createHash("sha256").update(prompt).digest("hex")).toBe(hash));

  it("asks for the guess last, and allows it to be unsure", () => {
    expect(LABEL_PROMPT_WITH_KIND).toContain(`"unsure"`);
    expect(LABEL_PROMPT_WITH_KIND.indexOf(`"kind": {`))
      .toBeGreaterThan(LABEL_PROMPT_WITH_KIND.indexOf(`"ingredientsComplete": false`));
  });

  const refusal = (status: number) => Object.assign(axiosError("ERR_BAD_REQUEST"), { response: { status } });
  const completeAnswer = JSON.stringify({ ...JSON.parse(answer), ingredientsComplete: true });

  it.each([429, 503])("asks the backup model when the first one answers %d", async (status) => {
    generateWithImages.mockRejectedValueOnce(refusal(status)).mockResolvedValueOnce(completeAnswer);
    const reading = await service.read(images);
    expect(reading.nutrients.calories).toBe(180);
    expect(generateWithImages).toHaveBeenCalledTimes(2);
    expect(generateWithImages.mock.calls[1]).toEqual([
      LABEL_PROMPT, images, { timeoutMs: expect.any(Number), model: "gemini-3.5-flash-lite" },
    ]);
  });

  it("never calls the ingredient list of the backup model complete", async () => {
    generateWithImages.mockResolvedValueOnce(completeAnswer);
    expect((await service.read(images)).ingredientsComplete).toBe(true);
    generateWithImages.mockRejectedValueOnce(refusal(429)).mockResolvedValueOnce(completeAnswer);
    expect((await service.read(images)).ingredientsComplete).toBe(false);
  });

  it.each([400, 401, 403, 500])("does not ask the backup model after a %d", async (status) => {
    generateWithImages.mockRejectedValue(refusal(status));
    expect(await failure()).toBeInstanceOf(BadGatewayException);
    expect(generateWithImages).toHaveBeenCalledTimes(1);
  });

  it("reports an AI failure when the backup model refuses too", async () => {
    generateWithImages.mockRejectedValue(refusal(429));
    const error = await failure();
    expect(error.getResponse()).toMatchObject({ errorKey: "foodLabels.errors.ai" });
    expect(generateWithImages).toHaveBeenCalledTimes(2);
    expectNoPhoto(error);
  });

  it("gives both models 45 seconds together", async () => {
    jest.useFakeTimers();
    generateWithImages
      .mockImplementationOnce(() => new Promise((_, reject) => setTimeout(() => reject(refusal(503)), 30000)))
      .mockReturnValueOnce(new Promise(() => undefined));
    let error: HttpException | undefined;
    const done = failure().then((e) => { error = e; });
    await jest.advanceTimersByTimeAsync(44999);
    expect(generateWithImages.mock.calls[1][2].timeoutMs).toBe(15000);
    expect(error).toBeUndefined();
    await jest.advanceTimersByTimeAsync(1);
    await done;
    expect(error).toBeInstanceOf(GatewayTimeoutException);
  });

  it("tells the model how to report what it cannot read", () => {
    for (const rule of ["■", "未満", "listed elsewhere", "without thousands separators or units",
      "A range", "end of one line", "filled", "ingredientsHeading", "ingredientsHidden", "Report only these keys", "shrimp, crab, walnut, wheat, buckwheat, egg, milk, peanut, cashew, soy, sesame, fish, mollusc, barley_rye, other_nut"]) {
      expect(LABEL_PROMPT).toContain(rule);
    }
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
    expect(logged.flatMap((spy) => spy.mock.calls)).toHaveLength(1);
    expectNoPhoto(error);
  });

  it.each(["ECONNABORTED", "ETIMEDOUT"])("reports a %s from the client as a timeout", async (code) => {
    generateWithImages.mockRejectedValue(axiosError(code));
    const error = await failure();
    expect(error).toBeInstanceOf(GatewayTimeoutException);
    expect(error.getResponse()).toEqual({ errorKey: "foodLabels.errors.timeout", message: expect.any(String) });
    expectNoPhoto(error);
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

    // Jest fails this test on an unhandled rejection; a real tick lets Node report one before the test ends.
    jest.useRealTimers();
    rejectCall(axiosError("ECONNABORTED"));
    await new Promise((resolve) => setImmediate(resolve));
  });

  it("leaves no timer behind", async () => {
    jest.useFakeTimers();
    generateWithImages.mockResolvedValue(answer);
    await service.read(images);
    expect(jest.getTimerCount()).toBe(0);
  });
});
