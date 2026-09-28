import { vi, afterEach } from "vitest";
import React from "react";
import { cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

// Ensure Testing Library unmounts between tests even when vitest globals
// are not injected into project workspaces (prevents cross-test DOM leaks).
afterEach(() => {
  cleanup();
});

// Mock Next.js router
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
  usePathname: () => "/admin/intake",
  useSearchParams: () => new URLSearchParams(),
}));

// Mock auth client
vi.mock("@/lib/auth-client", () => ({
  useSession: () => ({
    data: { user: { id: "dev-user", email: "test@test.com", name: "Test User" } },
    isPending: false,
    error: null,
  }),
  signIn: { social: vi.fn() },
  signOut: vi.fn(),
}));

// Mock sonner toast
vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
    promise: vi.fn(),
  },
}));

// Mock lucide-react icons as simple SVG components
vi.mock("lucide-react", () => {
  const icons = [
    "CalendarDays", "ChevronLeft", "ChevronRight", "Loader2",
    "ArrowRight", "FileSpreadsheet", "Check", "Copy", "Mail",
    "ScanLine", "ArrowUpRight", "ClipboardPaste", "Database",
    "Leaf", "Package", "BarChart2", "ShoppingBag", "Truck",
    "UtensilsCrossed", "AlertCircle", "Eye", "PenLine",
    "Sparkles", "Trash2", "Upload", "UploadCloud", "ChevronsUpDown",
    "Plus", "ChevronDown", "Info",
    // Shell / shared navigation graph (responsive-shell, mobile-nav,
    // app-sidebar, restaurant-switcher, command palette, dialogs).
    "Menu", "X", "XIcon", "Building2", "CheckIcon", "ChevronDownIcon",
    "ChevronRightIcon", "ChevronUpIcon", "CircleCheckIcon", "CircleIcon",
    "ClipboardList", "Download", "FileInput", "GitBranch", "Home",
    "InfoIcon", "Lightbulb", "Loader2Icon", "LogOut", "OctagonXIcon",
    "Package2", "PackageSearch", "Palette", "Receipt", "ReceiptText",
    "Rocket", "Search", "Settings", "ShieldCheck", "ShoppingCart",
    "Sprout", "Store", "TrendingUp", "TriangleAlertIcon", "Users",
    "BarChart3", "BookOpen", "Bell",
  ];
  const exports: Record<string, React.FC<React.SVGProps<SVGSVGElement>>> = {};
  icons.forEach(name => {
    exports[name] = (props: React.SVGProps<SVGSVGElement>) => React.createElement("svg", { "data-testid": name.toLowerCase(), ...props });
  });
  return exports;
});

// Suppress console.error for expected errors in tests
const originalError = console.error;
console.error = (...args: Parameters<typeof console.error>) => {
  if (
    args[0]?.includes?.("invariant expected app router to be mounted") ||
    args[0]?.includes?.("useRouter") ||
    args[0]?.includes?.("An update to") ||
    args[0]?.includes?.("act(...)")
  ) {
    return;
  }
  originalError.apply(console, args);
};