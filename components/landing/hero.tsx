import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { KLogo } from "./landing-navbar";

export function Hero() {
  return (
    <section className="relative overflow-hidden bg-black text-center pt-8">

      {/* ── Layer 1: Outer soft background glow (Figma rect1, Screen 60%) ── */}
      {/* Width 1825px, Height 886px. Colors: #23B41E @45%, #2FEB58 @25%, #000 @0% */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-[40px] w-[1825px] h-[886px] z-0 mix-blend-screen opacity-60"
        style={{
          background:
            "radial-gradient(ellipse 50% 50% at 50% 50%, " +
            "rgba(35,180,30,0.45) 0%, " +
            "rgba(47,235,88,0.25) 50%, " +
            "rgba(0,0,0,0) 100%)",
        }}
      />

      {/* ── Layer 2: Bright inner dome (Figma rect2, Screen 92%) ── */}
      {/* Width 1686px, Height 1011px. Colors: #2FFF00 @28%, #4ED61C @18%, #19370C @5.42%, #000 @0% */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-[49px] w-[1686px] h-[1011px] z-0 mix-blend-screen opacity-92"
        style={{
          background:
            "radial-gradient(ellipse 50% 50% at 50% 50%, " +
            "rgba(47,255,0,0.28) 0%, " +
            "rgba(78,214,28,0.18) 45%, " +
            "rgba(25,55,12,0.0542) 75%, " +
            "rgba(0,0,0,0) 100%)",
        }}
      />

      {/* ── Layer 3: Rotating Mesh Grid (Figma bg_removal, Soft Light) ── */}
      {/* Fits inside the layout. Fades out at the bottom using a CSS linear gradient mask */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 opacity-40 mix-blend-soft-light"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), " +
            "linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)",
          backgroundSize: "55px 55px",
          maskImage: "linear-gradient(to bottom, black 50%, transparent 90%)",
          WebkitMaskImage: "linear-gradient(to bottom, black 50%, transparent 90%)",
        }}
      />

      {/* ── Upper block: logo + title + subtitle + buttons ── */}
      {/* Sits relative above the background gradients */}
      <div className="relative z-10 mx-auto flex max-w-2xl flex-col items-center px-6 pb-12 pt-12">

        {/* K logo – large centrepiece with radiant glow */}
        <KLogo
          className="mb-5 h-14 w-14 drop-shadow-[0_0_22px_rgba(52,211,153,0.95)]"
        />

        {/* Brand name */}
        <h1 className="mb-5 text-[30px] font-bold tracking-tight text-white sm:text-[34px]">
          KIIT<span className="text-emerald-400">Katalog</span>
        </h1>

        {/* Tagline */}
        <h2 className="mb-10 text-[28px] font-bold leading-[1.25] tracking-tight text-white sm:text-[36px]">
          Your Gateway to
          <br />
          Academic Excellence
        </h2>

        {/* CTA buttons */}
        <div className="flex items-center justify-center gap-4">
          <Link
            href="/swap"
            className="flex items-center gap-2 rounded-md border border-white/20 bg-[#0a0f0a] px-6 py-2.5 text-[13px] font-medium text-white transition-colors duration-75 hover:bg-white/5"
          >
            Section Swap
            <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} />
          </Link>
          <Link
            href="/dashboard"
            className="flex items-center gap-2 rounded-md border border-white/20 bg-[#0a0f0a] px-6 py-2.5 text-[13px] font-medium text-white transition-colors duration-75 hover:bg-white/5"
          >
            Browse PYQs & Notes
            <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} />
          </Link>
        </div>
      </div>

      {/* ── Convex Dome Silhouette (SVG curve overlay) ── */}
      {/* Masks the bottom of the background gradients, forming a crisp hill curve */}
      <div className="relative w-full h-[100px] overflow-hidden select-none pointer-events-none z-10">
        <svg
          viewBox="0 0 1440 100"
          preserveAspectRatio="none"
          className="absolute bottom-0 w-full h-full text-black fill-black"
        >
          <path d="M0,100 Q720,0 1440,100 L1440,200 L0,200 Z" />
        </svg>
      </div>

      {/* ── Lower block: description text — clearly below the dome curve ── */}
      <div className="relative z-10 bg-black mx-auto max-w-full px-6 pb-20 pt-6">
        <p className="mx-auto max-w-[440px] text-[14.5px] leading-[1.75] text-gray-300/90 sm:text-[16px]">
          Discover a smarter way to study with organized academic resources,
          community&nbsp;&#8209;&nbsp;powered contributions, and tools
          designed to simplify every semester.
        </p>
      </div>

    </section>
  );
}
