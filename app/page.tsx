import Link from "next/link";

export default function Home() {
  return (
    <main>
      {/* Hero Section */}
      <section className="px-8 py-24 max-w-4xl mx-auto text-center">
        <p className="text-sm uppercase tracking-widest text-amber-400 mb-4">
          Fragrance Discovery Engine
        </p>
        <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight mb-6">
          Find your next signature scent without blind-buying.
        </h1>
        <p className="text-lg text-zinc-400 mb-10 max-w-2xl mx-auto">
          Filter by occasion, projection, and core note families—from crisp
          aquatics to dark resinous oud—and rule out notes you dislike.
        </p>
        <div className="flex justify-center gap-4">
          <Link
            href="/finder"
            className="bg-amber-500 text-zinc-950 font-semibold px-6 py-3 rounded-lg hover:bg-amber-400 transition"
          >
            Start Scent Finder
          </Link>
          <a
            href="#how-it-works"
            className="border border-zinc-700 px-6 py-3 rounded-lg hover:bg-zinc-900 transition"
          >
            See How It Works
          </a>
        </div>
      </section>

      {/* Feature Grid */}
      <section
        id="how-it-works"
        className="px-8 py-20 max-w-6xl mx-auto border-t border-zinc-800"
      >
        <h2 className="text-2xl font-bold mb-10 text-center">
          Three Steps to Your Match
        </h2>
        <div className="grid md:grid-cols-3 gap-8">
          <div className="p-6 rounded-xl bg-zinc-900 border border-zinc-800">
            <span className="text-amber-400 font-mono text-sm">01</span>
            <h3 className="text-xl font-semibold mt-2 mb-3">
              Set Occasion & Intensity
            </h3>
            <p className="text-zinc-400 text-sm leading-relaxed">
              Dial in whether you need a daily freshie for humid weather or a
              heavy evening scent.
            </p>
          </div>

          <div className="p-6 rounded-xl bg-zinc-900 border border-zinc-800">
            <span className="text-amber-400 font-mono text-sm">02</span>
            <h3 className="text-xl font-semibold mt-2 mb-3">
              Filter Core Notes
            </h3>
            <p className="text-zinc-400 text-sm leading-relaxed">
              Toggle yes or no across fresh, warm sweet, floral, woody musky,
              and oud profiles.
            </p>
          </div>

          <div className="p-6 rounded-xl bg-zinc-900 border border-zinc-800">
            <span className="text-amber-400 font-mono text-sm">03</span>
            <h3 className="text-xl font-semibold mt-2 mb-3">
              Exclude Dealbreakers
            </h3>
            <p className="text-zinc-400 text-sm leading-relaxed">
              Strip out specific allergens or notes that clash with your skin
              chemistry before viewing top matches.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}