import { Sidebar } from "@/components/sidebar";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a href="#main" className="btn btn-main sr-only z-50 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Skip to content
      </a>
      <Sidebar />
      {env.practice && (
        <p className="fixed top-3 left-[72px] z-30 flex min-h-12 items-center rounded-2xl bg-white px-4 text-sm shadow-soft md:top-4 md:left-1/2 md:-translate-x-1/2">
          Practice mode<span className="hidden sm:inline">: not the real AI</span>
        </p>
      )}
      <main id="main" className="min-h-dvh md:pl-[80px]">
        {children}
      </main>
    </>
  );
}
