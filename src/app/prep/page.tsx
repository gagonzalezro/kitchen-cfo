import type { Metadata } from "next";
import { PrepListPage } from "@/components/prep/prep-list-page";

export const metadata: Metadata = {
  title: "Prep List — ProfitLens",
};

export const dynamic = "force-dynamic";

export default function PrepPage() {
  return <PrepListPage />;
}
