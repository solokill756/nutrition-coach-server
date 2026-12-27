import { mentionsAllergen } from "./allergy-words";
import type { AdviceData, AdviceGate, AdviceTopic } from "./types";

/** One reviewed way to act on a topic, in English for the AI: the kinds of food or the moment it is for, then what to do. */
type Way = {
  text: string;
  /** Eating less of the food itself, not of its salt or fat. */
  less?: true;
  /** Fruit has potassium, which a doctor may limit for a person with a condition. */
  fruit?: true;
  weighIn?: true;
};

// No digits and no allergen-free claims. The spec holds each way, written out in every language, against the answer check.
export const WAYS: Record<AdviceTopic, Way[]> = {
  salt: [
    { text: "Noodles in broth: eat the noodles and toppings and leave most of the broth in the bowl." },
    { text: "Instant or cup noodles: stir in only part of the seasoning powder and throw the rest of the packet away." },
    { text: "Cold noodles or food with a dipping sauce: dip only the tip instead of soaking it." },
    { text: "Rice bowls with sauce: ask the shop for less sauce; in Japanese that is つゆ少なめ." },
    { text: "Boxed meals, cutlets and fried food: leave the sauce packet closed." },
    { text: "Boxed meals and set meals: leave the pickles that come with them." },
    { text: "Soup cooked at home: put in more vegetables and less seasoning." },
    { text: "Pickles and pickled plums: next time take a kind with a lower 食塩相当量 (salt) line." },
    { text: "Salted or grilled fish: add no sauce at the table; use lemon or vinegar for flavour." },
    { text: "Packaged food: next time compare the 食塩相当量 (salt) line with a similar product and take the lower one." },
  ],
  saturated_fat: [
    { text: "Meat with fat or skin: cut off the white fat or the skin before eating." },
    { text: "Breaded or deep-fried meat: next time take the grilled or boiled version." },
    { text: "Braised dishes, stews and curry: let the dish cool and skim off the fat that sets on top before heating it again." },
    { text: "Milk: buy the low-fat kind next time; the pack says 低脂肪." },
    { text: "Curry and rice bowls: next time take the version with vegetables or lean meat." },
    { text: "Ice cream, chocolate and sweet bread: put part of the pack away before you start eating.", less: true },
    { text: "Ice cream, chocolate and sweet bread: keep it for another day and have fruit as the next snack.", fruit: true },
    { text: "Sandwiches and rice balls with mayonnaise: next time take one with another filling." },
  ],
  energy: [
    { text: "Rice dishes and boxed meals: ask for less rice; in Japanese that is ご飯少なめ.", less: true },
    { text: "Deep-fried food: next time take the grilled or boiled version." },
    { text: "Sweet bread, snacks and sweets: put part of the pack away before you start eating.", less: true },
    { text: "Noodles and rice bowls: add a vegetable side dish and eat it first." },
    { text: "Dishes with dressing, mayonnaise or sauce: ask for it on the side and use a little." },
  ],
  habit: [
    { text: "Rice balls, bread and noodles from a shop: add a bag of cut vegetables (カット野菜) from the same shop." },
    { text: "Boxed meals: next time take the one with more vegetable side dishes." },
    { text: "Soups and stir-fried dishes cooked at home: add frozen vegetables while cooking." },
    { text: "Plain rice: put a vegetable side dish next to it and eat that first." },
    { text: "Meat, fish or eggs: serve them on a bed of vegetables." },
    { text: "Salads: make a little more and keep it in the fridge for the next day." },
  ],
  water: [
    { text: "Any meal: drink a glass of water with it." },
    { text: "Going out: fill a bottle with water before leaving home." },
    { text: "Vending machines and shops: take unsweetened tea; the label says 無糖." },
  ],
  weight: [
    { text: "After a meal: take a short walk near home." },
    { text: "Weighing: do it before breakfast, at the same time as last time.", weighIn: true },
    { text: "At the station or at work: take the stairs." },
  ],
};

/** The ways this person may get. A way that names something they are allergic to is left out as a whole. */
export function waysFor(topic: AdviceTopic, gate: AdviceGate, { profile, weighIns }: AdviceData): string[] {
  const hasCondition = profile.conditions.some((condition) => condition.trim() !== "");
  return WAYS[topic]
    .filter(({ less, fruit, weighIn }) =>
      !(less && gate.blockEatLess) && !(fruit && hasCondition) && !(weighIn && weighIns.today))
    .map(({ text }) => text)
    .filter((text) => !mentionsAllergen(text, profile.allergies));
}
