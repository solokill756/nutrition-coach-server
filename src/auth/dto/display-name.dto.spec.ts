import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { UpdateProfileDto } from "../../users/dto/update-profile.dto";
import { RegisterDto } from "./register.dto";

const forms = [
  ["sign-up", RegisterDto, { email: "an@example.com", password: "password1" }],
  ["profile update", UpdateProfileDto, {}],
] as const;

describe.each(forms)("display name on %s", (_form, Dto, rest) => {
  const send = (displayName: string) => {
    const dto = plainToInstance(Dto as typeof RegisterDto, { ...rest, displayName });
    return { dto, errors: validateSync(dto) };
  };

  it.each(["葵", "蓮", "An"])("accepts %p", (name) => {
    expect(send(name).errors).toHaveLength(0);
  });

  it("cuts the spaces around it, also the Japanese one", () => {
    const { dto, errors } = send(" 　葵　 ");
    expect(errors).toHaveLength(0);
    expect(dto.displayName).toBe("葵");
  });

  it.each(["", " ", "   ", "　　"])("refuses %p", (name) => {
    expect(send(name).errors).toHaveLength(1);
  });
});
