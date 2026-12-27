import { RecipeBuilderController } from "./recipe-builder.controller";

const request = { user: { userId: 7 } };

function setup() {
  const vision: any = {
    recognizeIngredients: jest.fn().mockResolvedValue([{ name: "egg", confidence: 1 }]),
    recognizeImage: jest.fn().mockResolvedValue([{ name: "egg", confidence: 1 }]),
  };
  const search: any = {
    searchIngredients: jest.fn().mockResolvedValue([]),
    batchSearchIngredients: jest.fn().mockResolvedValue([]),
  };
  const controller = new RecipeBuilderController({} as any, {} as any, vision, search);
  return { controller, search };
}

describe("RecipeBuilderController ingredient search", () => {
  const egg = [expect.objectContaining({ name: "egg" })];

  it("searches for the signed-in user after recognising an image URL", async () => {
    const { controller, search } = setup();
    await controller.recognizeIngredients(request, { imageUrl: "https://example.test/a.jpg", topK: 3 });
    expect(search.batchSearchIngredients).toHaveBeenCalledWith(egg, 7, 3);
  });

  it("searches for the signed-in user after recognising a photo", async () => {
    const { controller, search } = setup();
    const photo: any = { buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]) };
    await controller.recognizePhoto(request, photo);
    expect(search.batchSearchIngredients).toHaveBeenCalledWith(egg, 7, 5);
  });

  it("matches typed ingredients for the signed-in user", async () => {
    const { controller, search } = setup();
    await controller.matchIngredients(request, { ingredients: [{ name: "egg" }] });
    expect(search.searchIngredients).toHaveBeenCalledWith(egg, 7, 5);
  });
});
