import { FixturesGalleryClient } from "./fixtures-client";

export async function generateStaticParams() {
  // Only generate in development
  if (process.env.NODE_ENV !== "development") {
    return [];
  }
  return [{}];
}

export default function FixturesGallery() {
  // Only render in development
  if (process.env.NODE_ENV !== "development") {
    return null;
  }

  return <FixturesGalleryClient />;
}