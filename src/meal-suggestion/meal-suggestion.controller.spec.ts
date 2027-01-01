import "reflect-metadata";
import {
  BadRequestException, ConflictException, Global, INestApplication, Module, ValidationPipe,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { getDataSourceToken } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { DashboardEventBus } from "../dashboard/dashboard-event-bus";
import { DashboardEventsModule } from "../dashboard/dashboard-events.module";
import { OllamaService } from "../ollama/ollama.service";
import { MealSuggestionCleanupService } from "./meal-suggestion-cleanup.service";
import { MealSuggestionSchemaService } from "./meal-suggestion-schema.service";
import { MealSuggestionStoreService } from "./meal-suggestion-store.service";
import { MealSuggestionModule } from "./meal-suggestion.module";
import { MealSuggestionService } from "./meal-suggestion.service";
import { ShopFoodService } from "./shop-items/shop-food.service";
import { SuggestItemsService } from "./suggest-items.service";

const SECRET = "test-secret";
const USER = 7;
const REQUEST_ID = "6f1f7a3e-0b0e-4c55-9d2a-000000000001";
const KEY = "SHOP:onigiri-salmonx2+SHOP:tofu-150x1";

/** What the server asked the database for when it started. */
const startUp: string[] = [];
// Stands in for Postgres.
const dataSource = {
  options: { type: "postgres" },
  entityMetadatas: [],
  // Every account that a token names is there.
  getRepository: () => ({ existsBy: async () => true }),
  transaction: async (work: (manager: unknown) => Promise<unknown>) =>
    work({ query: async (sql: string) => { startUp.push(sql); return []; } }),
  query: jest.fn(async (): Promise<unknown[]> => []),
};
// MEAL_SUGGESTION_ACCESS is not set, as on a server that was never told about it.
const config = { get: (key: string) => (key === "JWT_SECRET" ? SECRET : undefined) };

@Global()
@Module({
  providers: [
    { provide: getDataSourceToken() as typeof DataSource, useValue: dataSource },
    { provide: ConfigService, useValue: config },
  ],
  exports: [getDataSourceToken() as typeof DataSource, ConfigService],
})
class EnvironmentModule {}

@Module({ imports: [EnvironmentModule, DashboardEventsModule, MealSuggestionModule] })
class TestModule {}

const bearer = `Bearer ${new JwtService().sign({ sub: USER, type: "access" }, { secret: SECRET })}`;

describe("MealSuggestionController", () => {
  let app: INestApplication;
  let url: string;

  beforeAll(async () => {
    // Logs its settings.
    jest.spyOn(OllamaService.prototype, "onModuleInit").mockImplementation(async () => undefined);
    app = await NestFactory.create(TestModule, { logger: false, abortOnError: false, forceCloseConnections: true });
    // As in main.ts.
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      exceptionFactory: () => new BadRequestException({ errorKey: "validation.failed", message: "Please check your input" }),
    }));
    await app.listen(0, "127.0.0.1");
    url = `${await app.getUrl()}/api/MealSuggestion`;
  });

  afterAll(async () => {
    await app?.close();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const send = (method: string, path: string, body?: unknown, authorization = bearer) =>
    fetch(`${url}${path}`, {
      method,
      headers: { authorization, "content-type": "application/json", "x-tz-offset-minutes": "540" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  /** The real service with every call replaced, and the news to the dashboard. */
  function spies() {
    const service = app.get(MealSuggestionService);
    return {
      get: jest.spyOn(service, "get").mockResolvedValue({ state: "done_today" }),
      select: jest.spyOn(service, "select").mockResolvedValue(undefined),
      eat: jest.spyOn(service, "eat").mockResolvedValue({ ids: [100, 101], dateKey: "2026-12-29" }),
      changed: jest.spyOn(app.get(DashboardEventBus), "emitDiaryChanged").mockImplementation(() => undefined),
    };
  }

  function expectNothingCalled({ get, select, eat, changed }: ReturnType<typeof spies>) {
    for (const spy of [get, select, eat, changed]) expect(spy).not.toHaveBeenCalled();
  }

  // Account deletion deletes from "MealSuggestion", so it fails when nothing creates the table.
  it("creates the table at start-up and has the store and the clean-up", () => {
    expect(app.get(MealSuggestionSchemaService)).toBeInstanceOf(MealSuggestionSchemaService);
    expect(app.get(MealSuggestionStoreService)).toBeInstanceOf(MealSuggestionStoreService);
    expect(app.get(MealSuggestionCleanupService)).toBeInstanceOf(MealSuggestionCleanupService);
    expect(startUp.some((sql) => sql.includes(`CREATE TABLE IF NOT EXISTS "MealSuggestion"`))).toBe(true);
  });

  // A failure to read them is only logged, so a missing part would go unseen.
  it("reads the scanned foods of the person", async () => {
    jest.spyOn(app.get(ShopFoodService), "foodIds").mockResolvedValue(new Map());
    dataSource.query.mockClear();
    await app.get(SuggestItemsService).forUser(USER, []);
    expect(dataSource.query).toHaveBeenCalledWith(expect.stringContaining(`"FoodLabel"`), [USER, expect.any(Date)]);
  });

  it("needs a token on every endpoint", async () => {
    const calls = spies();
    expect((await send("GET", "?language=vi", undefined, "")).status).toBe(401);
    expect((await send("POST", "/5/select", { key: KEY }, "")).status).toBe(401);
    expect((await send("POST", "/5/eat", { key: KEY, requestId: REQUEST_ID }, "")).status).toBe(401);
    expectNothingCalled(calls);
  });

  it("answers off by default through the real module", async () => {
    // Other modules asked the database when they started.
    dataSource.query.mockClear();
    const response = await send("GET", "?language=vi");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ state: "off" });
    for (const [path, body] of [["/5/select", { key: KEY }], ["/5/eat", { key: KEY, requestId: REQUEST_ID }]] as const) {
      const refused = await send("POST", path, body);
      expect(refused.status).toBe(404);
      expect(await refused.json()).toMatchObject({ errorKey: "mealSuggestion.errors.notFound" });
    }
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it("passes the person, the timezone header and the language", async () => {
    const { get } = spies();
    const response = await send("GET", "?language=ja");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ state: "done_today" });
    expect(get).toHaveBeenCalledWith(USER, expect.any(Date), 540, "ja");
  });

  it("answers 200 to a choice", async () => {
    const { select, changed } = spies();
    const response = await send("POST", "/5/select", { key: KEY });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(select).toHaveBeenCalledWith(USER, 5, KEY);
    expect(changed).not.toHaveBeenCalled();
  });

  it("takes the largest id and the longest key", async () => {
    const { select } = spies();
    const key = "a".repeat(300);
    expect((await send("POST", `/${Number.MAX_SAFE_INTEGER}/select`, { key })).status).toBe(200);
    expect(select).toHaveBeenCalledWith(USER, Number.MAX_SAFE_INTEGER, key);
  });

  it.each([
    ["no language", ""],
    ["another language", "?language=fr"],
    ["two languages", "?language=vi&language=ja"],
    ["an extra field", "?language=vi&userId=8"],
  ])("answers 400 to a look with %s", async (_name, query) => {
    const calls = spies();
    const response = await send("GET", query);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ errorKey: "validation.failed" });
    expectNothingCalled(calls);
  });

  it.each(["0", "abc", "-1", "1.5", "1e3", "0x10", "%205", "5%20", "05", "9007199254740992", "9".repeat(40)])(
    "answers 400 to the id %s", async (id) => {
      const calls = spies();
      expect((await send("POST", `/${id}/select`, { key: KEY })).status).toBe(400);
      expect((await send("POST", `/${id}/eat`, { key: KEY, requestId: REQUEST_ID })).status).toBe(400);
      expectNothingCalled(calls);
    });

  it.each([
    ["no key", {}],
    ["an empty key", { key: "" }],
    ["a key that is no text", { key: 5 }],
    ["a key that is too long", { key: "a".repeat(301) }],
    ["an extra field", { key: KEY, userId: 8 }],
  ])("answers 400 to a choice and a meal with %s", async (_name, body) => {
    const calls = spies();
    expect((await send("POST", "/5/select", body)).status).toBe(400);
    expect((await send("POST", "/5/eat", { requestId: REQUEST_ID, ...body })).status).toBe(400);
    expectNothingCalled(calls);
  });

  it.each([
    ["no request id", { key: KEY }],
    ["a request id that is no uuid", { key: KEY, requestId: "abc" }],
    ["a request id in a list", { key: KEY, requestId: [REQUEST_ID] }],
  ])("answers 400 to a meal with %s", async (_name, body) => {
    const calls = spies();
    const response = await send("POST", "/5/eat", body);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ errorKey: "validation.failed" });
    expectNothingCalled(calls);
  });

  it("refreshes the dashboard on the day of the meal", async () => {
    const { eat, changed } = spies();
    const response = await send("POST", "/5/eat", { key: KEY, requestId: REQUEST_ID });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ids: [100, 101], dateKey: "2026-12-29" });
    expect(eat).toHaveBeenCalledWith(USER, 5, KEY, REQUEST_ID);
    expect(changed.mock.calls).toEqual([[USER, "2026-12-29"]]);
  });

  it("refreshes nothing when the meal was not logged", async () => {
    const { eat, changed } = spies();
    eat.mockRejectedValue(new ConflictException({ errorKey: "mealSuggestion.errors.changed", message: "This meal has changed" }));
    const response = await send("POST", "/5/eat", { key: KEY, requestId: REQUEST_ID });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ errorKey: "mealSuggestion.errors.changed" });
    expect(changed).not.toHaveBeenCalled();
  });
});
