import NotFound from "./(app)/not-found";

/** For addresses outside the panel's pages, which have no menu and no main area of their own. */
export default function RootNotFound() {
  return (
    <main id="main" className="mx-auto max-w-4xl">
      <NotFound />
    </main>
  );
}
