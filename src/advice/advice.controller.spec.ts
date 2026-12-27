import "reflect-metadata";
import { Global, INestApplication, Module, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { getDataSourceToken, getRepositoryToken } from "@nestjs/typeorm";
import { DataSource } from "typeorm";
import { AppUserEntity } from "../auth/entities/app-user.entity";
import { JwtStrategy } from "../auth/jwt.strategy";
import { DashboardEventsModule } from "../dashboard/dashboard-events.module";
import { OllamaService } from "../ollama/ollama.service";
import { RetrievalService } from "../retrieval/retrieval.service";
import { VectorService } from "../retrieval/vector.service";
import { AdviceModule } from "./advice.module";
import { AdviceService } from "./advice.service";

const SECRET = "test-secret";
const USER = 7;
const DELETED_USER = 9;
const OWN_ADVICE = 5;

// Stands in for Postgres: one advice, owned by USER.
const dataSource = {
  options: { type: "postgres" },
  entityMetadatas: [],
  getRepository: () => ({}),
  // Other modules update their data at start-up.
  transaction: async () => undefined,
  query: jest.fn(async (sql: string, parameters: unknown[] = []): Promise<unknown[]> => {
    if (sql.includes(`INSERT INTO "AdviceConsent"`)) return parameters[0] === DELETED_USER ? [] : [{ UserId: "7" }];
    if (sql.includes(`UPDATE "Advice"`)) return [[], parameters[0] === OWN_ADVICE && parameters[1] === USER ? 1 : 0];
    return [];
  }),
};
const config = { get: (key: string) => (key === "JWT_SECRET" ? SECRET : undefined) };

@Global()
@Module({
  providers: [
    { provide: getDataSourceToken() as typeof DataSource, useValue: dataSource },
    { provide: ConfigService, useValue: config },
    // An account can also be deleted right after its token was checked, so this one always finds it.
    { provide: getRepositoryToken(AppUserEntity), useValue: { existsBy: async () => true } },
    JwtStrategy,
  ],
  exports: [getDataSourceToken() as typeof DataSource, ConfigService],
})
class EnvironmentModule {}

@Module({ imports: [EnvironmentModule, DashboardEventsModule, AdviceModule] })
class TestModule {}

const bearer = (userId: number) => `Bearer ${new JwtService().sign({ sub: userId, type: "access" }, { secret: SECRET })}`;

describe("AdviceController", () => {
  let app: INestApplication;
  let url: string;
  let today: jest.SpyInstance;
  let generate: jest.SpyInstance;

  beforeAll(async () => {
    // These log their settings, load the document index or reach for the embedding model.
    for (const service of [OllamaService, RetrievalService, VectorService]) {
      jest.spyOn(service.prototype, "onModuleInit").mockImplementation(async () => undefined);
    }
    app = await NestFactory.create(TestModule, { logger: false, abortOnError: false, forceCloseConnections: true });
    // As in main.ts.
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    await app.listen(0, "127.0.0.1");
    url = `${await app.getUrl()}/api/advice`;
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    dataSource.query.mockClear();
    today = jest.spyOn(app.get(AdviceService), "today").mockResolvedValue({ id: OWN_ADVICE } as never);
    generate = jest.spyOn(app.get(AdviceService), "generate").mockResolvedValue({ id: 6 } as never);
  });

  afterEach(() => {
    today.mockRestore();
    generate.mockRestore();
  });

  const send = (method: string, path: string, body?: unknown, authorization = bearer(USER)) =>
    fetch(`${url}${path}`, {
      method,
      headers: { authorization, "content-type": "application/json", "x-tz-offset-minutes": "540" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  it("requires a token on every endpoint", async () => {
    expect((await send("GET", "/today?language=vi", undefined, "")).status).toBe(401);
    expect((await send("POST", "/today?language=vi", undefined, "")).status).toBe(401);
    expect((await send("POST", "/5/feedback", { value: "helpful" }, "")).status).toBe(401);
    expect((await send("PUT", "/consent", { allowed: true }, "")).status).toBe(401);
    expect(today).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it.each(["vi", "ja", "en"])("shows today's advice in %s on the person's own calendar day", async (language) => {
    const response = await send("GET", `/today?language=${language}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: OWN_ADVICE });
    expect(today).toHaveBeenCalledWith(USER, language, 540);
  });

  it.each(["?language=fr", "", "?language=", "?language=vi&language=ja", "?language=vi&userId=8"])(
    "answers 400 to the query %p", async (query) => {
      expect((await send("GET", `/today${query}`)).status).toBe(400);
      expect((await send("POST", `/today${query}`)).status).toBe(400);
      expect(today).not.toHaveBeenCalled();
      expect(generate).not.toHaveBeenCalled();
    });

  it("answers 200 to a request for new advice", async () => {
    const response = await send("POST", "/today?language=ja");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: 6 });
    expect(generate).toHaveBeenCalledWith(USER, "ja", 540);
    expect(today).not.toHaveBeenCalled();
  });

  it.each(["helpful", "not_for_me"])("saves the feedback %s", async (value) => {
    const response = await send("POST", "/5/feedback", { value });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ ok: true });
    expect(dataSource.query.mock.calls[0][1]).toEqual([OWN_ADVICE, USER, value]);
  });

  it("answers 404 to feedback on another person's advice", async () => {
    expect((await send("POST", "/5/feedback", { value: "helpful" }, bearer(8))).status).toBe(404);
    expect((await send("POST", "/6/feedback", { value: "helpful" })).status).toBe(404);
  });

  it.each(["0", "-1", "1.5", "abc", "99999999999999999999", "05"])("answers to the advice id %s as to an unknown one", async (id) => {
    const unknown = await send("POST", "/6/feedback", { value: "helpful" });
    dataSource.query.mockClear();
    const response = await send("POST", `/${id}/feedback`, { value: "helpful" });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual(await unknown.json());
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it.each([{ value: "great" }, { value: null }, {}, { value: "helpful", userId: 8 }])(
    "answers 400 to the feedback %j", async (body) => {
      expect((await send("POST", "/5/feedback", body)).status).toBe(400);
      expect(dataSource.query).not.toHaveBeenCalled();
    });

  it.each([true, false])("saves the consent %s", async (allowed) => {
    const response = await send("PUT", "/consent", { allowed });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(dataSource.query.mock.calls[0][1]).toEqual([USER, allowed]);
  });

  it.each([{ allowed: "yes" }, { allowed: "true" }, { allowed: 1 }, { allowed: null }, {}])(
    "answers 400 to the consent %j", async (body) => {
      expect((await send("PUT", "/consent", body)).status).toBe(400);
      expect(dataSource.query).not.toHaveBeenCalled();
    });

  it("answers 404 to the consent of a deleted account", async () => {
    expect((await send("PUT", "/consent", { allowed: true }, bearer(DELETED_USER))).status).toBe(404);
  });
});
