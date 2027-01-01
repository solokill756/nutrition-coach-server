import "reflect-metadata";
import {
  BadGatewayException, Global, INestApplication, Module, ValidationPipe,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { getDataSourceToken, getRepositoryToken } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { AppUserEntity } from "../auth/entities/app-user.entity";
import { JwtStrategy } from "../auth/jwt.strategy";
import { GeminiVisionClient } from "../ollama/gemini-vision.client";
import { OllamaService } from "../ollama/ollama.service";
import { FoodLabelsModule } from "./food-labels.module";
import { FoodLabelsService } from "./food-labels.service";

const SECRET = "test-secret";

// Stands in for Postgres and the environment: no database or AI service is reached.
const dataSource = {
  options: { type: "postgres" },
  entityMetadatas: [],
  getRepository: () => ({}),
  query: jest.fn(async (_sql: string, _parameters?: unknown[]): Promise<unknown[]> => [{ Count: 1 }]),
  transaction: (work: (manager: unknown) => unknown): unknown => work(dataSource),
};
const config = { get: (key: string) => (key === "JWT_SECRET" ? SECRET : undefined) };

@Global()
@Module({
  providers: [
    { provide: getDataSourceToken() as typeof DataSource, useValue: dataSource },
    { provide: ConfigService, useValue: config },
    // User 7 is the only one who has not deleted their account.
    { provide: getRepositoryToken(AppUserEntity), useValue: { existsBy: async ({ id }: { id: number }) => id === 7 } },
    JwtStrategy,
  ],
  exports: [getDataSourceToken() as typeof DataSource, ConfigService],
})
class EnvironmentModule {}

@Module({ imports: [EnvironmentModule, FoodLabelsModule] })
class TestModule {}

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
const label = {
  nameJa: "おにぎり", nameVi: "", nameEn: "", brand: "",
  basis: { kind: "package", servingAmount: null, servingsPerPackage: null, packageAmount: null, amountUnit: null },
  nutrients: {
    calories: 180, proteinG: null, fatG: null, carbsG: null, saltG: null, sugarsG: null, fiberG: null,
    saturatedFatG: null,
  },
  estimated: false, ingredientsJa: "", ingredientsVi: "", ingredientsEn: "", allergens: [],
  ingredientsComplete: false, ingredientsConfirmed: false, barcode: null, source: "manual",
};

describe("FoodLabelsModule", () => {
  let app: INestApplication;
  let url: string;
  let authorization: string;
  let startUpSql: string;
  let ai: jest.SpyInstance;
  let save: jest.SpyInstance;
  let findOwn: jest.SpyInstance;
  let setKind: jest.SpyInstance;
  let findByBarcode: jest.SpyInstance;

  beforeAll(async () => {
    // Only logs the AI settings and may warm the model up.
    jest.spyOn(OllamaService.prototype, "onModuleInit").mockImplementation(() => undefined);
    // A missing provider fails the test instead of killing the worker.
    app = await NestFactory.create(TestModule, { logger: false, abortOnError: false, forceCloseConnections: true });
    // As in main.ts.
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    await app.listen(0, "127.0.0.1");
    startUpSql = dataSource.query.mock.calls.map(([sql]) => sql).join("\n");
    url = `${await app.getUrl()}/api/food-labels`;
    const token = new JwtService().sign({ sub: 7, type: "access" }, { secret: SECRET });
    authorization = `Bearer ${token}`;
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    dataSource.query.mockClear();
    ai = jest.spyOn(app.get(GeminiVisionClient), "generateWithImages")
      .mockResolvedValue(JSON.stringify({ nameJa: "おにぎり" }));
    save = jest.spyOn(app.get(FoodLabelsService), "save").mockResolvedValue({ foodId: 1 } as never);
    findOwn = jest.spyOn(app.get(FoodLabelsService), "findOwn").mockResolvedValue({ foodId: 12 } as never);
    setKind = jest.spyOn(app.get(FoodLabelsService), "setKind").mockResolvedValue({ foodId: 12 } as never);
    findByBarcode = jest.spyOn(app.get(FoodLabelsService), "findByBarcode").mockResolvedValue({ foodId: 3 } as never);
  });

  afterEach(() => jest.restoreAllMocks());

  const upload = (files: Buffer[], auth = authorization) => {
    const body = new FormData();
    files.forEach((file, i) => body.append("files", new Blob([new Uint8Array(file)]), `${i}.jpg`));
    return fetch(`${url}/read`, { method: "POST", headers: { authorization: auth }, body });
  };

  const send = (method: "POST" | "PUT", path: string, body: unknown, auth = authorization) =>
    fetch(`${url}${path}`, {
      method, headers: { authorization: auth, "content-type": "application/json" }, body: JSON.stringify(body),
    });

  const get = (path: string, auth = authorization) => fetch(`${url}${path}`, { headers: { authorization: auth } });

  const kind = { role: "starch", style: "rice", hasVegetables: false };

  it("answers 401 to the unexpired token of a deleted account", async () => {
    const old = `Bearer ${new JwtService().sign({ sub: 8, type: "access" }, { secret: SECRET })}`;
    expect((await upload([jpeg], old)).status).toBe(401);
    expect((await send("POST", "", label, old)).status).toBe(401);
    expect(save).not.toHaveBeenCalled();
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it("creates the label tables at start-up", () => {
    expect(startUpSql).toContain(`CREATE TABLE IF NOT EXISTS "FoodLabel"`);
    expect(startUpSql).toContain(`CREATE TABLE IF NOT EXISTS "FoodLabelRead"`);
  });

  it("requires a token on every endpoint", async () => {
    expect((await upload([jpeg], "")).status).toBe(401);
    expect((await send("POST", "", label, "")).status).toBe(401);
    expect((await send("PUT", "/1", label, "")).status).toBe(401);
    expect((await get("/1", "")).status).toBe(401);
    expect((await send("PUT", "/1/kind", { kind }, "")).status).toBe(401);
    expect(dataSource.query).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(findOwn).not.toHaveBeenCalled();
    expect(setKind).not.toHaveBeenCalled();
  });

  it("reads up to three photos", async () => {
    const response = await upload([jpeg, jpeg, jpeg]);
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ nameJa: "おにぎり" });
    expect(ai.mock.calls[0][1]).toHaveLength(3);
    expect(dataSource.query.mock.calls[0][1]?.[0]).toBe(7);
  });

  it.each([
    ["no photo", []],
    ["a fourth photo", [jpeg, jpeg, jpeg, jpeg]],
    ["a file that is not a photo", [Buffer.from("hello world!")]],
  ])("answers 400 to %s without using up a read", async (_case, files) => {
    expect((await upload(files)).status).toBe(400);
    expect(dataSource.query).not.toHaveBeenCalled();
    expect(ai).not.toHaveBeenCalled();
  });

  it("answers 429 without calling the AI when the daily limit is used up", async () => {
    dataSource.query.mockResolvedValueOnce([]);
    const response = await upload([jpeg]);
    expect(response.status).toBe(429);
    expect(ai).not.toHaveBeenCalled();
  });

  it("keeps the read counted when the AI call fails", async () => {
    ai.mockRejectedValueOnce(new BadGatewayException());
    expect((await upload([jpeg])).status).toBe(502);
    expect(dataSource.query).toHaveBeenCalledTimes(1);
  });

  it("saves a label for the user of the token", async () => {
    expect((await send("POST", "", label)).status).toBe(201);
    expect(save).toHaveBeenLastCalledWith(7, expect.objectContaining(label));

    expect((await send("PUT", "/12", label)).status).toBe(200);
    expect(save).toHaveBeenLastCalledWith(7, expect.objectContaining(label), 12);
  });

  it("reads and changes the kind for the user of the token", async () => {
    const found = await get("/12");
    expect(found.status).toBe(200);
    expect(await found.json()).toEqual({ foodId: 12 });
    expect(findOwn).toHaveBeenLastCalledWith(7, 12);

    for (const value of [kind, { ...kind, role: "none" }, { role: "none" }, null]) {
      const response = await send("PUT", "/12/kind", { kind: value });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ foodId: 12 });
      expect(setKind).toHaveBeenLastCalledWith(7, 12, value);
    }
    expect(save).not.toHaveBeenCalled();
  });

  it.each([
    ["an unknown role", { kind: { ...kind, role: "x" } }],
    ["who chose it", { kind: { ...kind, by: "ai" } }],
    ["a list", { kind: [kind] }],
    ["an empty body", {}],
    ["no body", undefined],
    ["a user id", { kind, userId: 8 }],
  ])("answers 400 to a change of the kind with %s", async (_case, body) => {
    expect((await send("PUT", "/12/kind", body)).status).toBe(400);
    expect(setKind).not.toHaveBeenCalled();
  });

  it("keeps the routes by barcode and by food apart", async () => {
    expect((await get("/barcode/4901930017310")).status).toBe(200);
    expect(findByBarcode).toHaveBeenLastCalledWith(7, "4901930017310");
    expect(findOwn).not.toHaveBeenCalled();

    expect((await get("/barcode")).status).toBe(400);
    expect((await get("/12")).status).toBe(200);
    expect(findByBarcode).toHaveBeenCalledTimes(1);

    expect((await send("PUT", "/12", label)).status).toBe(200);
    expect(setKind).not.toHaveBeenCalled();
  });

  it.each([
    ["a user id in the body", { ...label, userId: 8 }],
    ["an array instead of a label", [label]],
    ["an empty array", []],
    ["no body", undefined],
  ])("answers 400 to %s", async (_case, body) => {
    expect((await send("POST", "", body)).status).toBe(400);
    expect((await send("PUT", "/1", body)).status).toBe(400);
    expect(save).not.toHaveBeenCalled();
  });

  it.each(["0", "-1", "1.5", "abc", "99999999999999999999", "9007199254740992", "0x10", "1e3", "%205", "05", "+5"])("answers 400 to the food id %s", async (foodId) => {
    expect((await send("PUT", `/${foodId}`, label)).status).toBe(400);
    expect((await get(`/${foodId}`)).status).toBe(400);
    expect((await send("PUT", `/${foodId}/kind`, { kind })).status).toBe(400);
    expect(save).not.toHaveBeenCalled();
    expect(findOwn).not.toHaveBeenCalled();
    expect(setKind).not.toHaveBeenCalled();
  });
});
