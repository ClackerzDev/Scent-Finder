import Link from "next/link";

const NOTE_RUN = [
  "Oud",
  "Iris",
  "Vanilla",
  "Bergamot",
  "Amber",
  "Vetiver",
  "Sandalwood",
  "Musk",
  "Rose",
  "Tonka",
];

const STEPS = [
  {
    number: "01",
    title: "Tell us your taste",
    body: "Pick the notes you love and the ones you avoid, plus the occasions, seasons, and budget you actually live in.",
  },
  {
    number: "02",
    title: "Get ranked matches",
    body: "Every fragrance is scored against your preferences. Allergies and must-have notes are hard filters, never suggestions.",
  },
  {
    number: "03",
    title: "Know why it fits",
    body: "Each match explains itself: which notes landed, which occasion it suits, and what it costs.",
  },
];

function Prism() {
  return (
    <svg
      viewBox="0 0 900 900"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="h-auto w-full overflow-visible"
      role="presentation"
    >
      <defs>
        <linearGradient
          id="prism-left"
          x1="220"
          y1="260"
          x2="520"
          y2="840"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#1e1e22" />
          <stop offset="0.5" stopColor="#111114" />
          <stop offset="1" stopColor="#050507" />
        </linearGradient>
        <linearGradient
          id="prism-bevel"
          x1="400"
          y1="110"
          x2="720"
          y2="500"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#6d6659" />
          <stop offset="0.55" stopColor="#38342d" />
          <stop offset="1" stopColor="#1d1b18" />
        </linearGradient>
        <linearGradient
          id="prism-right"
          x1="560"
          y1="420"
          x2="700"
          y2="840"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#474137" />
          <stop offset="0.5" stopColor="#24221e" />
          <stop offset="1" stopColor="#0a0a0b" />
        </linearGradient>
        <linearGradient
          id="prism-edge"
          x1="400"
          y1="110"
          x2="740"
          y2="500"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#f4ecdc" stopOpacity="0.95" />
          <stop offset="0.35" stopColor="#d8c8a8" stopOpacity="0.55" />
          <stop offset="1" stopColor="#7a7263" stopOpacity="0.08" />
        </linearGradient>
        <radialGradient
          id="prism-glow"
          cx="0"
          cy="0"
          r="1"
          gradientTransform="translate(520 330) rotate(90) scale(330)"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#c9b99a" stopOpacity="0.22" />
          <stop offset="1" stopColor="#c9b99a" stopOpacity="0" />
        </radialGradient>
        <radialGradient
          id="prism-scoop"
          cx="0"
          cy="0"
          r="1"
          gradientTransform="translate(300 590) rotate(72) scale(180 320)"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#000000" stopOpacity="0.92" />
          <stop offset="1" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <clipPath id="prism-left-clip">
          <path d="M400 110 L120 520 L450 840 Z" />
        </clipPath>
        <filter id="prism-soft">
          <feGaussianBlur stdDeviation="26" />
        </filter>
        <filter id="prism-edge-glow">
          <feGaussianBlur stdDeviation="6" />
        </filter>
        <filter id="prism-inner">
          <feGaussianBlur stdDeviation="20" />
        </filter>
      </defs>

      <ellipse
        cx="520"
        cy="330"
        rx="360"
        ry="330"
        fill="url(#prism-glow)"
        filter="url(#prism-soft)"
      />
      <ellipse
        cx="520"
        cy="560"
        rx="340"
        ry="120"
        transform="rotate(-14 520 560)"
        stroke="#c9b99a"
        strokeOpacity="0.14"
        strokeWidth="1"
      />

      <g transform="rotate(-12 450 450)">
        <ellipse
          cx="480"
          cy="835"
          rx="265"
          ry="42"
          fill="#000000"
          fillOpacity="0.55"
          filter="url(#prism-soft)"
        />

        {/* Lower-right face */}
        <path
          d="M400 110 L760 500 L660 440 L450 840 Z"
          fill="url(#prism-right)"
        />
        {/* Upper-right bevel */}
        <path d="M400 110 L760 500 L660 440 Z" fill="url(#prism-bevel)" />
        {/* Left face */}
        <path d="M400 110 L120 520 L450 840 Z" fill="url(#prism-left)" />

        {/* Concave shading inside the left face */}
        <g clipPath="url(#prism-left-clip)">
          <ellipse
            cx="300"
            cy="590"
            rx="175"
            ry="300"
            transform="rotate(24 300 590)"
            fill="url(#prism-scoop)"
            filter="url(#prism-inner)"
          />
        </g>

        {/* Apex reflection streak */}
        <path
          d="M455 210 L655 390 L565 420 Z"
          fill="#ffffff"
          fillOpacity="0.06"
        />

        {/* Bevel glow, then the crisp metallic edge */}
        <path
          d="M400 110 L760 500"
          stroke="#c9b99a"
          strokeOpacity="0.22"
          strokeWidth="9"
          strokeLinecap="round"
          filter="url(#prism-edge-glow)"
        />
        <path
          d="M400 110 L760 500"
          stroke="url(#prism-edge)"
          strokeWidth="1.6"
          strokeLinecap="round"
        />

        {/* Secondary facet ridges */}
        <path
          d="M660 440 L760 500"
          stroke="#c9b99a"
          strokeOpacity="0.2"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <path
          d="M400 110 L120 520"
          stroke="#f0e7d6"
          strokeOpacity="0.1"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <path
          d="M760 500 L450 840"
          stroke="#d8c8a8"
          strokeOpacity="0.1"
          strokeWidth="1.4"
        />

        <circle cx="400" cy="110" r="3" fill="#f4ecdc" fillOpacity="0.95" />
      </g>
    </svg>
  );
}

export default function Home() {
  return (
    <main className="overflow-hidden">
      {/* Hero */}
      <section className="relative isolate overflow-hidden border-b border-white/[0.06]">
        {/* Ambient light */}
        <div aria-hidden className="pointer-events-none absolute inset-0 z-0">
          <div
            className="absolute -right-[18%] top-[4%] h-[85vmin] w-[85vmin] rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(circle at 50% 50%, rgba(201,185,154,0.16), transparent 68%)",
            }}
          />
          <div
            className="absolute -left-[20%] bottom-[-30%] h-[70vmin] w-[90vmin] rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(ellipse at 50% 50%, rgba(255,255,255,0.05), transparent 70%)",
            }}
          />
          <div
            className="absolute bottom-[-10%] right-[6%] h-[45vmin] w-[55vmin] rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(ellipse at 50% 50%, rgba(201,185,154,0.08), transparent 65%)",
            }}
          />
        </div>

        {/* Prism visual */}
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-[24%] -right-[18%] z-0 w-[115vw] max-w-[560px] opacity-60 sm:-right-[8%] sm:w-[80vw] sm:max-w-[640px] sm:opacity-80 lg:bottom-[-22%] lg:right-[-2%] lg:w-[48vw] lg:max-w-[720px] lg:opacity-100"
        >
          <div className="drift">
            <Prism />
          </div>
        </div>

        {/* Legibility gradient over the visual */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-[1]"
          style={{
            background:
              "linear-gradient(90deg, #08080a 0%, rgba(8,8,10,0.72) 34%, rgba(8,8,10,0) 60%)",
          }}
        />

        {/* Grain */}
        <div aria-hidden className="grain-layer z-10" />

        {/* Copy */}
        <div className="relative z-20 mx-auto flex min-h-[calc(100svh-5rem)] w-full max-w-[1440px] flex-col justify-center px-6 pb-20 pt-24 md:px-10 lg:pr-[44%]">
          <p className="reveal flex items-center gap-4 text-[10px] uppercase tracking-[0.4em] text-bone/55 md:text-[11px]">
            <span aria-hidden className="h-px w-10 bg-bone/30" />
            The fragrance finder
          </p>

          <h1 className="reveal reveal-1 mt-8 text-[clamp(3.2rem,8.6vw,7.4rem)] font-extrabold uppercase leading-[0.86] tracking-[-0.055em]">
            Scent
            <span className="block">
              <span className="text-champagne">+</span> Memory.
            </span>
          </h1>

          <p className="reveal reveal-2 mt-8 max-w-[27rem] text-[15px] leading-[1.75] text-bone/50 md:mt-10 md:text-[17px]">
            Tell us the notes you love and the ones you avoid. We rank every
            fragrance against your taste, occasion, and budget — and tell you
            why it fits.
          </p>

          <div className="reveal reveal-3 mt-11 flex items-center gap-8 md:mt-14">
            <Link
              href="/match"
              className="border-b border-champagne/60 pb-2 text-[11px] font-semibold uppercase tracking-[0.28em] text-bone transition hover:border-champagne"
            >
              Start the match
            </Link>
            <Link
              href="/quiz"
              className="text-[10px] uppercase tracking-[0.28em] text-bone/55 transition hover:text-bone"
            >
              Take the quiz
            </Link>
            <a
              href="#how-it-works"
              aria-label="Scroll to how it works"
              className="flex h-12 w-12 items-center justify-center rounded-full border border-bone/15 text-bone/60 transition hover:border-bone/50 hover:text-bone"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden
              >
                <path
                  d="M8 2v11M3.5 8.5 8 13l4.5-4.5"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </a>
          </div>
        </div>

        {/* Vertical wordmark */}
        <div
          aria-hidden
          className="absolute right-5 top-1/2 z-20 hidden -translate-y-1/2 flex-col items-center gap-3 lg:flex"
        >
          {["S", "C", "E", "N", "T"].map((letter) => (
            <span
              key={letter}
              className="text-[9px] uppercase tracking-[0.2em] text-bone/30"
            >
              {letter}
            </span>
          ))}
        </div>
      </section>

      {/* Note marquee */}
      <section
        aria-hidden
        className="overflow-hidden border-b border-white/[0.06] py-5"
      >
        <div className="marquee-track flex w-max">
          {[0, 1].map((group) => (
            <ul
              key={group}
              className="flex shrink-0 items-center gap-10 pr-10 md:gap-16 md:pr-16"
            >
              {NOTE_RUN.map((note) => (
                <li
                  key={`${group}-${note}`}
                  className="flex items-center gap-10 md:gap-16"
                >
                  <span className="text-[10px] uppercase tracking-[0.36em] text-bone/35 md:text-[11px]">
                    {note}
                  </span>
                  <span className="h-1 w-1 rotate-45 bg-champagne/40" />
                </li>
              ))}
            </ul>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section
        id="how-it-works"
        className="relative border-b border-white/[0.06]"
      >
        <div className="mx-auto grid w-full max-w-[1440px] gap-12 px-6 py-24 md:px-10 md:py-32 lg:grid-cols-[0.75fr_1.25fr] lg:gap-20">
          <div>
            <p className="flex items-center gap-4 text-[10px] uppercase tracking-[0.4em] text-bone/55">
              <span aria-hidden className="h-px w-10 bg-bone/30" />
              Process
            </p>
            <h2 className="mt-6 text-[clamp(2rem,3.4vw,3.25rem)] font-bold uppercase leading-[0.95] tracking-[-0.03em]">
              Three steps.
              <span className="block text-bone/45">Zero blind buys.</span>
            </h2>
          </div>

          <ol className="grid gap-10 sm:grid-cols-3 sm:gap-8">
            {STEPS.map((step) => (
              <li key={step.number} className="border-t border-white/10 pt-6">
                <span className="text-[10px] uppercase tracking-[0.3em] text-champagne/70">
                  {step.number}
                </span>
                <h3 className="mt-6 text-lg font-semibold leading-snug">
                  {step.title}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-bone/55">
                  {step.body}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Closing statement */}
      <section className="relative border-b border-white/[0.06]">
        <div className="mx-auto flex w-full max-w-[1440px] flex-col items-start justify-between gap-10 px-6 py-24 md:px-10 md:py-32 lg:flex-row lg:items-end">
          <h2 className="max-w-3xl text-[clamp(2.1rem,5.2vw,4.4rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.04em]">
            Stop guessing.
            <span className="block text-champagne">Start matching.</span>
          </h2>
          <div className="flex flex-col items-start gap-4">
            <Link
              href="/match"
              className="group inline-flex items-center gap-4 text-[10px] uppercase tracking-[0.3em] text-bone"
            >
              Open the match
              <span
                aria-hidden
                className="h-px w-10 bg-champagne transition-all duration-300 group-hover:w-16"
              />
            </Link>
            <Link
              href="/quiz"
              className="text-[10px] uppercase tracking-[0.2em] text-bone/50 transition hover:text-bone"
            >
              Or take the four-step quiz
            </Link>
            <Link
              href="/finder"
              className="text-[10px] uppercase tracking-[0.2em] text-bone/50 transition hover:text-bone"
            >
              Or browse the full catalog
            </Link>
            <p className="text-[10px] uppercase tracking-[0.24em] text-bone/55">
              Free · No account required
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
