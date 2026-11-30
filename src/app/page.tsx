"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Activity, ArrowRight, LockKeyhole, ShieldCheck } from "lucide-react";

export default function HomePage() {
  const [health, setHealth] = useState<"checking" | "online" | "offline">("checking");

  useEffect(() => {
    fetch("/api/health", { cache: "no-store" })
      .then((response) => setHealth(response.ok ? "online" : "offline"))
      .catch(() => setHealth("offline"));
  }, []);

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#f7f8f5] text-slate-950">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(18,95,72,0.12),_transparent_36%),radial-gradient(circle_at_bottom_left,_rgba(218,166,75,0.10),_transparent_30%)]" />
      <nav className="relative mx-auto flex max-w-6xl items-center justify-between px-6 py-7">
        <Link href="/" className="flex items-center gap-3 font-semibold tracking-tight">
          <span className="grid size-10 place-items-center rounded-full bg-[#125f48] text-sm text-white">T</span>
          <span>Takshasila</span>
        </Link>
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 sm:flex">
            <span className={`size-2 rounded-full ${health === "online" ? "bg-emerald-500" : health === "offline" ? "bg-red-500" : "bg-amber-400"}`} />
            System {health}
          </div>
          <Link href="/login" className="rounded-full bg-slate-950 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#125f48]">
            Sign in
          </Link>
        </div>
      </nav>

      <section className="relative mx-auto grid max-w-6xl gap-12 px-6 pb-16 pt-20 md:grid-cols-[1.2fr_.8fr] md:pt-28">
        <div>
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#125f48]/15 bg-white px-3 py-1.5 text-xs font-medium text-[#125f48]">
            <ShieldCheck className="size-3.5" />
            Private organization portal
          </div>
          <h1 className="max-w-3xl text-5xl font-semibold leading-[1.03] tracking-[-0.04em] sm:text-7xl">
            One secure place for every <span className="font-serif italic text-[#125f48]">journey.</span>
          </h1>
          <p className="mt-7 max-w-xl text-lg leading-8 text-slate-600">
            Apply, submit documents, track verification, and access your organization resources with role-aware privacy.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link href="/signup" className="inline-flex items-center gap-2 rounded-full bg-[#125f48] px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#125f48]/15 transition hover:-translate-y-0.5">
              Create account <ArrowRight className="size-4" />
            </Link>
            <Link href="/login" className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-6 py-3.5 text-sm font-semibold text-slate-800 transition hover:border-slate-400">
              <LockKeyhole className="size-4" /> Secure sign in
            </Link>
          </div>
        </div>

        <div className="rounded-[2rem] border border-white bg-white/70 p-5 shadow-[0_24px_80px_rgba(24,39,32,0.10)] backdrop-blur">
          <div className="rounded-[1.4rem] bg-[#17261f] p-6 text-white">
            <div className="flex items-center justify-between">
              <span className="text-sm text-white/60">Application status</span>
              <Activity className="size-5 text-[#daa64b]" />
            </div>
            <div className="mt-12">
              <p className="text-sm text-white/60">Current stage</p>
              <p className="mt-2 text-3xl font-semibold">Ready to begin</p>
            </div>
            <div className="mt-8 flex gap-2">
              {["Registered", "Documents", "Verified", "Enrolled"].map((step, index) => (
                <div key={step} className="flex-1">
                  <div className={`h-1.5 rounded-full ${index === 0 ? "bg-[#daa64b]" : "bg-white/15"}`} />
                  <p className="mt-2 text-[10px] text-white/50">{step}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
