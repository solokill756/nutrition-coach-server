import { ConflictException, NotFoundException } from "@nestjs/common";
import { requestDb } from "./__fixtures__/request-db";
import { addOnce, type RequestKind } from "./add-once";

const ID = "6f1f7a3e-0b0e-4c55-9d2a-000000000001";

function setup() {
  const rows: any[] = [];
  const db = requestDb({ onCommit: (saved) => rows.push(...saved) });
  const add = (over: { userId?: number; kind?: RequestKind; requestId?: string; content?: object; fail?: boolean } = {}) => {
    const { userId = 1, kind = "logFood", requestId = ID, content = { text: "a" }, fail } = over;
    return addOnce(db.manager, userId, { kind, requestId, content }, async (manager) => {
      const row: any = await manager.save({ userId, ...content } as any);
      if (fail) throw new Error("connection lost");
      return { id: Number(row.id), at: new Date("2026-12-28T00:00:00Z") };
    });
  };
  return { ...db, rows, add };
}

describe("addOnce", () => {
  it("answers a repeat with the first answer and stores nothing again", async () => {
    const { add, rows } = setup();
    const first = await add();
    // As the person sees it: the answer leaves the server as JSON.
    expect(await add()).toEqual(JSON.parse(JSON.stringify(first)));
    expect(rows).toHaveLength(1);
  });

  it("stores once when the same request arrives many times at the same moment", async () => {
    const { add, rows } = setup();
    const answers = await Promise.all(Array.from({ length: 5 }, () => add()));
    expect(new Set(answers.map(({ id }) => id)).size).toBe(1);
    expect(rows).toHaveLength(1);
  });

  it("lets a request that failed be tried again", async () => {
    const { add, rows, claims } = setup();
    await expect(add({ fail: true })).rejects.toThrow("connection lost");
    expect(claims.size).toBe(0);
    await expect(add()).resolves.toMatchObject({ id: expect.any(Number) });
    expect(rows).toHaveLength(1);
  });

  it("lets a request that waited for a failed one go on", async () => {
    const { add, rows } = setup();
    const [failed, second] = await Promise.allSettled([add({ fail: true }), add()]);
    expect(failed.status).toBe("rejected");
    expect(second.status).toBe("fulfilled");
    expect(rows).toHaveLength(1);
  });

  it("keeps the ids of two people apart", async () => {
    const { add, rows } = setup();
    const first = await add();
    const other = await add({ userId: 2, content: { text: "b" } });
    expect(other.id).not.toBe(first.id);
    expect(rows.map(({ userId, text }) => [userId, text])).toEqual([[1, "a"], [2, "b"]]);
  });

  it.each([
    ["another kind of request", { kind: "addWater" as const }],
    ["other content", { content: { text: "b" } }],
    ["more content", { content: { text: "a", size: 1 } }],
  ])("refuses an id that was used for %s", async (_name, over) => {
    const { add, rows } = setup();
    await add();
    const refused = await add(over).catch((e) => e);
    expect(refused).toBeInstanceOf(ConflictException);
    expect(refused.getResponse()).toMatchObject({ errorKey: "common.errors.requestIdReused" });
    expect(rows).toHaveLength(1);
  });

  it("takes content for the same when only the order of its fields or an empty field differs", async () => {
    const { add, rows } = setup();
    await add({ content: { a: 1, b: { c: [1, 2], d: "x" } } });
    await add({ content: { b: { d: "x", c: [1, 2], e: null }, a: 1, f: undefined } });
    expect(rows).toHaveLength(1);
    await expect(add({ content: { a: 1, b: { c: [2, 1], d: "x" } } })).rejects.toBeInstanceOf(ConflictException);
  });

  it("keeps no readable content with the id", async () => {
    const { add, claims } = setup();
    await add({ content: { text: "private" } });
    expect([...claims.values()][0].content).toMatch(/^[0-9a-f]{64}$/);
  });

  it("adds nothing for a deleted account, and holds the account before anything else", async () => {
    const { add, rows, account, claims, statements } = setup();
    account.active = false;
    await expect(add()).rejects.toBeInstanceOf(NotFoundException);
    expect(rows).toHaveLength(0);
    expect(claims.size).toBe(0);
    expect(statements).toEqual([expect.stringMatching(/"DelFlag" = false FOR SHARE$/)]);
  });

  it("forgets the ids of this person that are older than two days", async () => {
    const { add, claims } = setup();
    const old = { kind: "logFood", content: null, answer: {}, createdAt: Date.now() - 3 * 86_400_000 };
    claims.set("1:old", old);
    claims.set("2:old", old);
    await add();
    expect([...claims.keys()]).toEqual(["2:old", `1:${ID}`]);
  });

  it("still knows an id that is sent again after more than two days", async () => {
    const { add, rows, claims } = setup();
    const first = await add();
    claims.get(`1:${ID}`)!.createdAt -= 3 * 86_400_000;
    await expect(add()).resolves.toMatchObject({ id: first.id });
    expect(rows).toHaveLength(1);
  });

  it("adds when the id is forgotten between its refusal and the reading of its answer", async () => {
    const { add, rows, claims } = setup();
    claims.set(`1:${ID}`, { kind: "logFood", content: null, answer: { id: 1 }, createdAt: 0 });
    jest.spyOn(claims, "get").mockImplementationOnce((key) => { claims.delete(key); return undefined; });
    await expect(add()).resolves.toMatchObject({ id: 100 });
    expect(rows).toHaveLength(1);
    await expect(add()).resolves.toMatchObject({ id: 100 });
  });

  it("forgets old ids only when it adds something, so that a repeat holds no other id", async () => {
    const { add, claims } = setup();
    await add();
    claims.set("1:old", { kind: "logFood", content: null, answer: {}, createdAt: 0 });
    await add();
    await expect(add({ kind: "addWater" })).rejects.toBeInstanceOf(ConflictException);
    expect(claims.has("1:old")).toBe(true);
    await add({ requestId: "6f1f7a3e-0b0e-4c55-9d2a-000000000002" });
    expect(claims.has("1:old")).toBe(false);
  });
});
