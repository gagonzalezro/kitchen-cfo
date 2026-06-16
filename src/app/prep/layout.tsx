import { Toaster } from "@/components/ui/sonner";

// Slim layout: the prep list is used on a phone in the kitchen — no top nav,
// the page renders its own compact sticky header.
export default function PrepLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background">
      {children}
      <Toaster position="top-center" />
    </div>
  );
}
