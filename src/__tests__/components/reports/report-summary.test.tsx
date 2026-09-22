import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { ReportSummary } from "@/components/reports/report-summary";
import type { DecisionAction, DecisionTone, DecisionDriver, DecisionNumber, DecisionContextItem } from "@/services/reports/report-decision-brief";

const MOCK_BRIEF = {
  restaurant: "Demo Restaurant",
  weekStart: "2026-09-14",
  weekEnd: "2026-09-20",
  status: "SENT" as const,
  narrativeStatus: "GENERATED" as const,
  headline: "You lost $2,840 this week",
  recoveryLine: "$1,920 estimated opportunity (not recovered cash)",
  confidenceLabel: "Medium confidence",
  confidenceTone: "warning" as DecisionTone,
  confidenceNote: "Some data is still incomplete — treat this as directional.",
  numbers: [
    { label: "Variance", value: "$2,840", note: "above plan", tone: "danger" as DecisionTone },
    { label: "Recoverable", value: "$1,920", note: "if top actions land", tone: "warning" as DecisionTone },
    { label: "Sales", value: "$28,450", note: "this week", tone: "default" as DecisionTone },
  ] as DecisionNumber[],
  drivers: [
    { id: "1", title: "Tomatoes: supplier pricing moved against you", detail: "Review supplier pricing or compare backup suppliers.", impactAud: 1200, tone: "warning" as DecisionTone },
    { id: "2", title: "Chicken: usage ran above recipe target", detail: "Tighten prep and portioning.", impactAud: 890, tone: "warning" as DecisionTone },
    { id: "3", title: "Lettuce: combined price and usage pressure", detail: "Supplier pricing and prep both need attention.", impactAud: 650, tone: "danger" as DecisionTone },
  ] as DecisionDriver[],
  actions: [
    { id: "1", title: "Review Tomatoes supplier pricing before next order", detail: "Owner · This week · $1,200 at stake", impactAud: 1200, owner: "Owner" as const, due: "This week" as const, tone: "warning" as DecisionTone, evidence: [] },
    { id: "2", title: "Tighten Chicken prep today", detail: "Kitchen · Today · $890 at stake", impactAud: 890, owner: "Kitchen" as const, due: "Today" as const, tone: "warning" as DecisionTone, evidence: [] },
    { id: "3", title: "Fix Lettuce supplier and prep this week", detail: "Owner + kitchen · This week · $650 at stake", impactAud: 650, owner: "Shared" as const, due: "This week" as const, tone: "danger" as DecisionTone, evidence: [] },
  ] as DecisionAction[],
  contextPreview: "Food Cost 28.5% vs 25.0% target · Coverage 72% recipe coverage · Sales Days 5/7 captured this week",
  contextItems: [
    { label: "Food Cost", value: "28.5%", note: "vs 25.0% target" },
    { label: "Coverage", value: "72%", note: "recipe coverage" },
    { label: "Sales Days", value: "5/7", note: "captured this week" },
    { label: "Narrative", value: "Ready", note: "owner and kitchen briefs available" },
    { label: "Confidence", value: "Medium confidence", note: "treat as directional" },
  ] as DecisionContextItem[],
};

describe("ReportSummary", () => {
  it("renders headline and recovery line", () => {
    render(<ReportSummary brief={MOCK_BRIEF} />);
    expect(screen.getByText("You lost $2,840 this week")).toBeInTheDocument();
    expect(screen.getByText("$1,920 estimated opportunity (not recovered cash)")).toBeInTheDocument();
  });

  it("renders confidence badge", () => {
    render(<ReportSummary brief={MOCK_BRIEF} />);
    expect(screen.getByText("Medium confidence")).toBeInTheDocument();
  });

  it("renders metric tiles", () => {
    render(<ReportSummary brief={MOCK_BRIEF} />);
    expect(screen.getByText("Variance")).toBeInTheDocument();
    expect(screen.getByText("$2,840")).toBeInTheDocument();
    expect(screen.getByText("Recoverable")).toBeInTheDocument();
    expect(screen.getByText("$1,920")).toBeInTheDocument();
    expect(screen.getByText("Sales")).toBeInTheDocument();
    expect(screen.getByText("$28,450")).toBeInTheDocument();
  });

  it("renders drivers", () => {
    render(<ReportSummary brief={MOCK_BRIEF} />);
    expect(screen.getByText("Tomatoes: supplier pricing moved against you")).toBeInTheDocument();
    expect(screen.getByText("Chicken: usage ran above recipe target")).toBeInTheDocument();
    expect(screen.getByText("Lettuce: combined price and usage pressure")).toBeInTheDocument();
  });

  it("renders actions", () => {
    render(<ReportSummary brief={MOCK_BRIEF} />);
    expect(screen.getByText("Review Tomatoes supplier pricing before next order")).toBeInTheDocument();
    expect(screen.getByText("Tighten Chicken prep today")).toBeInTheDocument();
    expect(screen.getByText("Fix Lettuce supplier and prep this week")).toBeInTheDocument();
  });

  it("does not render Add data button when addDataHref is not provided", () => {
    render(<ReportSummary brief={MOCK_BRIEF} />);
    expect(screen.queryByRole("button", { name: /add data/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /add data/i })).not.toBeInTheDocument();
  });

  it("renders Add data button as Link when addDataHref is provided", () => {
    render(<ReportSummary brief={MOCK_BRIEF} addDataHref="/admin/intake" />);
    const addDataLink = screen.getByRole("link", { name: /add data/i });
    expect(addDataLink).toBeInTheDocument();
    expect(addDataLink).toHaveAttribute("href", "/admin/intake");
  });

  it("renders Plus icon in Add data button", () => {
    render(<ReportSummary brief={MOCK_BRIEF} addDataHref="/admin/intake" />);
    const addDataLink = screen.getByRole("link", { name: /add data/i });
    const plusIcon = addDataLink.querySelector("svg");
    expect(plusIcon).toBeInTheDocument();
  });

  it("renders context section", () => {
    render(<ReportSummary brief={MOCK_BRIEF} />);
    expect(screen.getByText("View context")).toBeInTheDocument();
    expect(screen.getByText("Food Cost 28.5% vs 25.0% target · Coverage 72% recipe coverage · Sales Days 5/7 captured this week")).toBeInTheDocument();
  });

  it("renders restaurant name and week range", () => {
    render(<ReportSummary brief={MOCK_BRIEF} />);
    expect(screen.getByText("Demo Restaurant")).toBeInTheDocument();
    expect(screen.getByText("AUD")).toBeInTheDocument();
  });
});