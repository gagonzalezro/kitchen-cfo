import { PublicBookingPage } from "@/components/book/public-booking-page";

export default async function BookPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <main className="min-h-screen bg-background px-4 py-6">
      <PublicBookingPage slug={slug} />
    </main>
  );
}
