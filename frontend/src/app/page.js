export default function HomePage() {
  return (
    <main className="min-h-screen bg-[#fffaf0] px-6 py-16 text-[#2f2618]">
      <section className="mx-auto max-w-3xl rounded-2xl border border-[#eadcc1] bg-white p-8 shadow-sm">
        <p className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-[#b66a16]">
          Phase 1
        </p>
        <h1 className="text-4xl font-bold">PujaConnect</h1>
        <p className="mt-4 max-w-2xl text-lg text-[#655d4f]">
          The Next.js and Express foundation is ready. Connect MongoDB, copy the
          environment examples, and verify the API health endpoint.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a
            className="rounded-lg bg-[#a64b10] px-5 py-3 font-semibold text-white"
            href="http://localhost:5000/api/v1/health"
            target="_blank"
            rel="noreferrer"
          >
            Open API health
          </a>
        </div>
      </section>
    </main>
  );
}
