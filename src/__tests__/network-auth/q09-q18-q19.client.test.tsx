import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { toast } from "sonner";
import { DailySalesForm } from "@/app/admin/intake/components/daily-sales-form";

// Q09 / Q18 / Q19 — client-simulation tests against the REAL form component.
// fetch is mocked to simulate: offline-before-send, timeout/lost-response
// after send, and 401 mid-session. No product code is modified; no real
// server or Neon Auth is involved (see evidence report for the explicit
// simulation-vs-integration boundary).
//
// What these tests prove about DailySalesForm
// (src/app/admin/intake/components/daily-sales-form.tsx):
// - catch → setError("Network error — check your connection and try again.")
//   (line 184); `revenues` state is never reset on error, so inputs survive.
// - finally → setSubmitting(false) (line 186); the submit button re-enables,
//   so the user can retry manually.
// - success path (toast + onSuccess + router.push) only runs after `res.ok`.
// - 401 responses fall into the generic `!res.ok` branch: inline error, no
//   redirect, no retry loop.

const originalFetch = global.fetch;

function mockFetchOnce(impl: (url: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  global.fetch = vi.fn().mockImplementationOnce(impl as typeof fetch);
}

function fillDay(label: RegExp, value: string) {
  const input = screen.getByLabelText(label) as HTMLInputElement;
  fireEvent.change(input, { target: { value } });
  return input;
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: /save sales data|saving/i }));
}

function successResponse() {
  return Promise.resolve({
    ok: true,
    status: 201,
    json: () =>
      Promise.resolve({ batchId: "batch-1", daysWithSales: 1, totalRevenue: 120.5, replaced: false }),
  });
}

describe("Q09/Q18/Q19 client simulation — DailySalesForm (real component)", () => {
  beforeEach(() => {
    global.fetch = vi.fn();
    vi.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.resetAllMocks();
  });

  it("Q18: offline before send → honest message, inputs preserved, manual recovery works", async () => {
    const onSuccess = vi.fn();
    render(<DailySalesForm onSuccess={onSuccess} />);

    const monday = fillDay(/revenue for mon/i, "120.50");

    // Simulate disconnection BEFORE the request leaves the client.
    // Single mock with queued behaviours so call counts accumulate.
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: () =>
          Promise.resolve({
            batchId: "batch-1",
            daysWithSales: 1,
            totalRevenue: 120.5,
            replaced: false,
          }),
      });
    global.fetch = fetchMock;
    submit();

    // Message: no false sync promise.
    const error = await screen.findByText("Network error — check your connection and try again.");
    expect(error).toBeInTheDocument();
    expect(screen.queryByText(/sync|background|queue|offline|automatic/i)).toBeNull();

    // Inputs conserved.
    expect(monday).toHaveValue(120.5);

    // No success declared: no callback, no success toast.
    expect(onSuccess).not.toHaveBeenCalled();
    expect(vi.mocked(toast.success)).not.toHaveBeenCalled();
    expect(global.fetch).toHaveBeenCalledTimes(1);

    // Recovery: connection back, same inputs, manual retry succeeds.
    // (toast is mocked in this environment, so the confirmed path is
    // asserted via onSuccess, which only fires after `res.ok`.)
    submit();

    // onSuccess fires only on the confirmed path.
    await vi.waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(onSuccess).toHaveBeenCalledWith("batch-1", false);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it("Q09: timeout after send (AbortError) → single call, no success, no auto-resend", async () => {
    const onSuccess = vi.fn();
    render(<DailySalesForm onSuccess={onSuccess} />);

    const tuesday = fillDay(/revenue for tue/i, "85");

    global.fetch = vi
      .fn()
      .mockRejectedValue(new DOMException("The operation was aborted.", "AbortError"));
    submit();

    await screen.findByText("Network error — check your connection and try again.");
    expect(tuesday).toHaveValue(85);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(vi.mocked(toast.success)).not.toHaveBeenCalled();

    // No automatic re-send of the write: still exactly one call after settling.
    await new Promise((r) => setTimeout(r, 50));
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("Q09: lost response / 500 after send → error shown, success never declared", async () => {
    const onSuccess = vi.fn();
    render(<DailySalesForm onSuccess={onSuccess} />);

    const wednesday = fillDay(/revenue for wed/i, "40");

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: () => Promise.resolve({ error: "Internal server error" }),
    });
    submit();

    await screen.findByText("Internal server error");
    expect(wednesday).toHaveValue(40);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(vi.mocked(toast.success)).not.toHaveBeenCalled();
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("Q19: 401 mid-session → inline error, no loop, no success, no extra calls", async () => {
    const onSuccess = vi.fn();
    render(<DailySalesForm onSuccess={onSuccess} />);

    const thursday = fillDay(/revenue for thu/i, "60");

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: () => Promise.resolve({ error: "Not authenticated" }),
    });
    submit();

    // Backend 401 surfaces as an inline form error (generic !res.ok branch).
    await screen.findByText("Not authenticated");
    expect(thursday).toHaveValue(60);

    // No success path, no redirect side-effect from the form itself.
    expect(onSuccess).not.toHaveBeenCalled();
    expect(vi.mocked(toast.success)).not.toHaveBeenCalled();

    // Absence of loops: no retry is scheduled by the component.
    await new Promise((r) => setTimeout(r, 50));
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("Q19: 401 does not disable the form — user keeps inputs and can retry after re-login", async () => {
    const onSuccess = vi.fn();
    render(<DailySalesForm onSuccess={onSuccess} />);

    const friday = fillDay(/revenue for fri/i, "200");

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: () => Promise.resolve({ error: "Not authenticated" }),
    });
    submit();
    await screen.findByText("Not authenticated");

    // Submit button re-enables (finally → setSubmitting(false)).
    const saveButton = screen.getByRole("button", { name: /save sales data/i });
    expect(saveButton).not.toBeDisabled();
    expect(friday).toHaveValue(200);

    // After re-login the same inputs retry cleanly (manual, user-initiated).
    mockFetchOnce(() => successResponse() as Promise<Response>);
    submit();
    await vi.waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
  });
});
