import { readOptions } from "./run-command";

describe("readOptions", () => {
  it("takes the known options", () => {
    expect(readOptions(["--undo", "--apply"], ["--apply", "--undo"])).toEqual(["--undo", "--apply"]);
    expect(readOptions([], ["--apply"])).toEqual([]);
  });

  it.each(["--undoo", "undo", "--aply"])("refuses %s", (arg) => {
    expect(() => readOptions([arg, "--apply"], ["--apply", "--undo"])).toThrow(`unknown option ${arg}`);
  });
});
