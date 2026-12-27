"use client";
export default function Failed({ reset }: { reset: () => void }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="text-center">
        <h1 className="text-[30px] font-semibold">This page didn&apos;t load</h1>
        <p className="mt-2 text-slate">Your projects are safe. Loading it again usually fixes it.</p>
        <button type="button" onClick={reset} className="btn btn-main mt-6">
          Load it again
        </button>
      </div>
    </main>
  );
}
