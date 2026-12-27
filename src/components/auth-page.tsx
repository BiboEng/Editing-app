"use client";
import { useRouter } from "next/navigation";
import { AuthForm } from "./auth-form";

export function AuthPage({ mode, credits, next }: { mode: "in" | "up"; credits: number; next: string }) {
  const r = useRouter();
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="panel arrive w-full max-w-[420px] p-7 sm:p-9">
        <AuthForm
          mode={mode}
          credits={credits}
          onDone={() => {
            r.replace(next);
            r.refresh();
          }}
        />
      </div>
    </main>
  );
}
