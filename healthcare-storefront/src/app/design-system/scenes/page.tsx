import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SceneMaker } from "./scene-maker";

export const metadata: Metadata = { title: "Still pictures of the scenes", robots: { index: false } };

/** For development: draws the still pictures in public/images/scenes again after an object has changed. */
export default function ScenesPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <SceneMaker />;
}
