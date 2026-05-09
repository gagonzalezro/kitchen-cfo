import { afterEach, describe, expect, it } from "vitest";
import {
  getDefaultNarrativeMode,
  parseNarrativeMode,
  resolveNarrativeMode,
} from "@/services/llm/generateNarrative";
import { cleanOllamaNarrative } from "@/services/llm/generateNarrative.ollama";

const ORIGINAL_ENV = {
  OLLAMA_MODEL: process.env.OLLAMA_MODEL,
  OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL,
};

afterEach(() => {
  if (ORIGINAL_ENV.OLLAMA_MODEL === undefined) {
    delete process.env.OLLAMA_MODEL;
  } else {
    process.env.OLLAMA_MODEL = ORIGINAL_ENV.OLLAMA_MODEL;
  }

  if (ORIGINAL_ENV.OLLAMA_BASE_URL === undefined) {
    delete process.env.OLLAMA_BASE_URL;
  } else {
    process.env.OLLAMA_BASE_URL = ORIGINAL_ENV.OLLAMA_BASE_URL;
  }
});

describe("narrative mode resolution", () => {
  it("parses supported modes", () => {
    expect(parseNarrativeMode("deterministic")).toBe("deterministic");
    expect(parseNarrativeMode("claude")).toBe("claude");
    expect(parseNarrativeMode("ollama")).toBe("ollama");
  });

  it("returns null for unknown modes", () => {
    expect(parseNarrativeMode("gpt")).toBeNull();
    expect(parseNarrativeMode(undefined)).toBeNull();
  });

  it("defaults to deterministic when no Ollama config exists", () => {
    delete process.env.OLLAMA_MODEL;
    delete process.env.OLLAMA_BASE_URL;

    expect(getDefaultNarrativeMode()).toBe("deterministic");
    expect(resolveNarrativeMode(undefined)).toBe("deterministic");
  });

  it("defaults to ollama when Ollama config exists", () => {
    process.env.OLLAMA_MODEL = "gemma4:latest";

    expect(getDefaultNarrativeMode()).toBe("ollama");
    expect(resolveNarrativeMode(undefined)).toBe("ollama");
  });

  it("preserves explicit mode over automatic default", () => {
    process.env.OLLAMA_MODEL = "gemma4:latest";

    expect(resolveNarrativeMode("claude")).toBe("claude");
  });
});

describe("cleanOllamaNarrative", () => {
  it("removes thought channel artifacts and trims whitespace", () => {
    const raw = `
<|channel|>thought
internal
<channel|>

Bottom line: Food cost is 33.0%.
`;

    expect(cleanOllamaNarrative(raw)).toBe("Bottom line: Food cost is 33.0%.");
  });

  it("collapses excessive blank lines", () => {
    const raw = "Bottom line: A.\n\n\n\nWhat changed: B.";
    expect(cleanOllamaNarrative(raw)).toBe("Bottom line: A.\n\nWhat changed: B.");
  });
});
