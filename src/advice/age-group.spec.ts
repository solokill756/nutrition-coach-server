import { ageGroup } from "./age-group";

describe("ageGroup", () => {
  it.each([
    [18, "18-29"], [29, "18-29"], [30, "30-49"], [49, "30-49"], [50, "50-64"], [64, "50-64"],
    [65, "65-74"], [74, "65-74"], [75, "75+"], [101, "75+"], [17, null], [null, null],
  ])("puts %s in %s", (age, group) => expect(ageGroup(age)).toBe(group));
});
