import { ManageBookingPage } from "@/components/book/manage-booking-page";

export default async function ManagePage({
  params,
}: {
  params: Promise<{ slug: string; token: string }>;
}) {
  const { slug, token } = await params;
  return (
    <main className="min-h-screen bg-background px-4 py-6">
      <ManageBookingPage slug={slug} token={token} />
    </main>
  );
}
