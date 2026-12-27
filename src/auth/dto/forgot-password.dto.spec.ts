import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { ForgotPasswordDto } from "./forgot-password.dto";

const errors = (body: object) => validateSync(plainToInstance(ForgotPasswordDto, body));

describe("ForgotPasswordDto", () => {
  it.each(["vi", "ja", "en", undefined])("accepts language %s", (language) => {
    expect(errors({ email: "an@example.com", language })).toHaveLength(0);
  });

  it("rejects another language", () => {
    expect(errors({ email: "an@example.com", language: "fr" })).toHaveLength(1);
  });
});
