import { NotFoundException } from "@nestjs/common";
import { AdviceProfileService } from "./advice-profile.service";

const USER = { age: 30, sex: "female", height: 170, weight: 62, allergies: ["Shellfish"] };

function build(user: object | null, weights: { weightKg: string }[], conditions: { conditionName: string }[] = []) {
  const userRepo = { findOne: jest.fn().mockResolvedValue(user) };
  const conditionRepo = { find: jest.fn().mockResolvedValue(conditions) };
  const weightService = { historyDescending: jest.fn().mockResolvedValue(weights) };
  const service = new AdviceProfileService(userRepo as never, conditionRepo as never, weightService as never);
  return { service, userRepo, conditionRepo, weightService };
}

describe("AdviceProfileService", () => {
  it("reads the profile, active conditions and latest logged weight", async () => {
    const { service, userRepo, conditionRepo, weightService } =
      build(USER, [{ weightKg: "60.50" }], [{ conditionName: "hypertension" }]);

    await expect(service.load(7)).resolves.toEqual({
      age: 30, sex: "female", heightCm: 170, weightKg: 60.5, conditions: ["hypertension"], allergies: ["Shellfish"],
    });
    expect(userRepo.findOne).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 7, delFlag: false } }));
    expect(conditionRepo.find).toHaveBeenCalledWith({ where: { userId: 7, isActive: true } });
    expect(weightService.historyDescending).toHaveBeenCalledWith(7, 1);
  });

  it("uses the profile weight when nothing is logged", async () => {
    expect((await build(USER, []).service.load(7)).weightKg).toBe(62);
  });

  it("leaves unknown values null", async () => {
    const { service } = build({ age: null, sex: null, height: null, weight: null, allergies: null }, []);
    await expect(service.load(7)).resolves.toEqual({
      age: null, sex: null, heightCm: null, weightKg: null, conditions: [], allergies: [],
    });
  });

  it("answers 404 for a deleted account", async () => {
    await expect(build(null, []).service.load(7)).rejects.toThrow(NotFoundException);
  });
});
