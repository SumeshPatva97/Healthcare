import Link from "next/link";

export default function NotFound() {
  return (
    <section className="py-16">
      <h1 className="text-3xl font-extrabold">This page does not exist</h1>
      <p className="mt-3 text-muted">The address may be wrong, or the page may have moved.</p>
      <Link href="/" className="mt-6 inline-block font-semibold text-accent-text underline">
        Go to the homepage
      </Link>
    </section>
  );
}
