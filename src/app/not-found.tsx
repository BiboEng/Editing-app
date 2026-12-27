import Link from "next/link";
export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="text-center">
        <h1 className="text-[30px] font-semibold">This page isn&apos;t here</h1>
        <p className="mt-2 text-slate">It may have been deleted, or it belongs to another account.</p>
        <Link href="/" className="btn btn-main mt-6">
          Edit a video
        </Link>
      </div>
    </main>
  );
}
