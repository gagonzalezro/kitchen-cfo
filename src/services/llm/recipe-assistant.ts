import { z } from "zod";
import { prisma } from "@/lib/db";
import { generateLocalModelObject } from "@/services/llm/local-model";

const StringListSchema = (maxItems: number) =>
  z.preprocess(
    (value) => (typeof value === "string" ? [value] : value),
    z.array(z.string().min(1).max(240)).max(maxItems).default([]),
  );

const RecipeAssistantDraftSchema = z.object({
  name: z.string().min(1).max(100),
  yieldServings: z.number().positive(),
  ingredients: z.array(
    z.object({
      ingredientId: z.string().min(1),
      quantityEP: z.number().positive(),
    }),
  ).max(20),
  missingIngredients: StringListSchema(20),
  notes: StringListSchema(5),
});

export type RecipeAssistantDraft = z.infer<typeof RecipeAssistantDraftSchema>;

const RECIPE_NOISE_PATTERNS = [
  /\badd\b/i,
  /\bburrito\b/i,
  /\bquesa(?:dilla)?\b/i,
  /\btaco\b/i,
  /\bbundle\b/i,
  /\bbox\b/i,
  /\bbrunch\b/i,
  /\blunch\b/i,
  /\bbottomless\b/i,
  /\bside\b/i,
  /\bbucket\b/i,
  /\bjug\b/i,
  /\bbtl\b/i,
  /\bgls\b/i,
  /\bpos\b/i,
];

function normalizeText(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function isLikelyRecipeIngredient(name: string) {
  return !RECIPE_NOISE_PATTERNS.some((pattern) => pattern.test(name));
}

function scoreIngredientCandidate(name: string, tokens: string[]) {
  const normalizedName = normalizeText(name);
  let score = 0;

  for (const token of tokens) {
    if (normalizedName.includes(token)) score += token.length >= 5 ? 4 : 2;
    if (normalizedName.startsWith(token)) score += 2;
  }

  return score;
}

function buildCandidateIngredients(
  ingredients: Array<{ id: string; name: string; baseUnit: string }>,
  notes: string,
) {
  const noteTokens = Array.from(
    new Set(
      normalizeText(notes)
        .split(" ")
        .filter((token) => token.length >= 3),
    ),
  );

  const filtered = ingredients.filter((ingredient) =>
    isLikelyRecipeIngredient(ingredient.name),
  );
  const scored = filtered
    .map((ingredient) => ({
      ingredient,
      score: scoreIngredientCandidate(ingredient.name, noteTokens),
    }))
    .toSorted((a, b) => b.score - a.score || a.ingredient.name.localeCompare(b.ingredient.name));

  const candidates = (scored.some((row) => row.score > 0)
    ? scored.filter((row) => row.score > 0).slice(0, 60)
    : scored.slice(0, 60)
  ).map((row) => row.ingredient);

  return candidates.map((ingredient) => ({
    ingredientId: ingredient.id,
    name: ingredient.name,
    baseUnit: ingredient.baseUnit,
  }));
}

function mergeDraftIngredients(items: RecipeAssistantDraft["ingredients"]) {
  const merged = new Map<string, number>();

  for (const item of items) {
    merged.set(
      item.ingredientId,
      Number(((merged.get(item.ingredientId) ?? 0) + item.quantityEP).toFixed(4)),
    );
  }

  return Array.from(merged.entries()).map(([ingredientId, quantityEP]) => ({
    ingredientId,
    quantityEP,
  }));
}

export async function generateRecipeDraft(params: {
  brandId: string;
  notes: string;
}): Promise<RecipeAssistantDraft> {
  const ingredients = await prisma.ingredient.findMany({
    where: { restaurantId: params.brandId, isActive: true },
    select: {
      id: true,
      name: true,
      baseUnit: true,
    },
    orderBy: { name: "asc" },
  });

  const trimmedNotes = params.notes.trim();
  const candidateIngredients = buildCandidateIngredients(ingredients, trimmedNotes);
  const payload = {
    candidateIngredients,
    userNotes: trimmedNotes,
  };

  const draft = await generateLocalModelObject({
    label: "recipe-assistant",
    prompt: `Create a rough recipe draft from the notes below.

Return JSON with exactly this shape:
{
  "name": "Chicken Burrito",
  "yieldServings": 8,
  "ingredients": [
    { "ingredientId": "abc", "quantityEP": 0.14 }
  ],
  "missingIngredients": ["mozzarella"],
  "notes": ["Assumed cooked rice"]
}

Rules:
- Choose ingredientId values only from candidateIngredients.
- If an ingredient is mentioned but not available, put it in missingIngredients and do not invent an id.
- quantityEP must be per serving, already converted into the ingredient base unit.
- If baseUnit is KG and notes say 140 g, quantityEP must be 0.14.
- If baseUnit is L and notes say 20 ml, quantityEP must be 0.02.
- If baseUnit is EACH and notes say 1 tortilla, quantityEP must be 1.
- ingredients must contain only ingredientId and quantityEP. Do not include ingredient names or units there.
- Keep the draft practical, short, and editable.

DATA:
${JSON.stringify(payload, null, 2)}`,
    system: `You turn rough kitchen notes into a structured recipe draft.

Return valid JSON only.
Do not invent catalog ids.
Do not include ingredients that are not in the candidate list.
If the serving count is unclear, choose the most likely baseline.`,
    schema: RecipeAssistantDraftSchema,
    temperature: 0,
    maxTokens: 420,
  });

  return {
    ...draft,
    ingredients: mergeDraftIngredients(draft.ingredients),
  };
}
