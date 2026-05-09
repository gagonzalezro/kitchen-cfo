import { beforeEach, describe, expect, it, vi } from "vitest";
import { BASE_WEEKLY_METRICS } from "@/__tests__/fixtures/weeklyMetrics";
import { answerReportQuestion } from "@/services/llm/report-assistant";

const { generateLocalModelText } = vi.hoisted(() => ({
  generateLocalModelText: vi.fn(),
}));

vi.mock("@/services/llm/local-model", () => ({
  generateLocalModelText,
}));

describe("answerReportQuestion", () => {
  beforeEach(() => {
    generateLocalModelText.mockReset();
    generateLocalModelText.mockResolvedValue("Grounded answer");
  });

  it("grounds the prompt on metrics and insights instead of prior narratives", async () => {
    await answerReportQuestion({
      metrics: BASE_WEEKLY_METRICS,
      question: "What moved food cost this week?",
      priorMetrics: null,
      priorWeeks: [],
    });

    expect(generateLocalModelText).toHaveBeenCalledTimes(1);
    const request = generateLocalModelText.mock.calls[0][0] as {
      prompt: string;
    };

    expect(request.prompt).toContain('"keyInsights"');
    expect(request.prompt).toContain('"currentReport"');
    expect(request.prompt).not.toContain("ownerNarrative");
    expect(request.prompt).not.toContain("chefNarrative");
  });
});
