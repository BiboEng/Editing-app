import { Sidebar } from "@/components/sidebar";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a href="#main" className="btn btn-main sr-only z-50 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Skip to content
      </a>
      <Sidebar />
      <main id="main" className="min-h-dvh md:pl-[80px]">
        {children}
      </main>
    </>
  );
}
