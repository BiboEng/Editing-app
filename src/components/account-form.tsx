"use client";
import { useRef, useState } from "react";
import { changePassword, deleteUser, signOut, updateUser } from "@/lib/auth-client";

export function AccountForm({ name, email }: { name: string; email: string }) {
  const [note, setNote] = useState<{ at: string; text: string; bad?: boolean } | null>(null),
    [busy, setBusy] = useState(false),
    d = useRef<HTMLDialogElement>(null),
    leave = () => {
      window.location.href = "/";
    };
  const run = async (
    at: string,
    fn: () => Promise<{ error?: { message?: string; code?: string } | null }>,
    ok: string,
  ) => {
    setBusy(true);
    setNote(null);
    try {
      const r = await fn();
      if (r.error)
        setNote({
          at,
          text: /INVALID_PASSWORD/.test(r.error.code ?? "")
            ? "That isn't your current password."
            : r.error.message || "That didn't work. Please try again.",
          bad: true,
        });
      else {
        setNote({ at, text: ok });
        return true;
      }
    } catch {
      setNote({ at, text: "Can't reach the server. Please try again.", bad: true });
    } finally {
      setBusy(false);
    }
    return false;
  };
  const Note = ({ at }: { at: string }) =>
    note?.at === at ? (
      <p role={note.bad ? "alert" : "status"} className={`text-sm ${note.bad ? "text-alarm" : "text-slate"}`}>
        {note.text}
      </p>
    ) : null;
  return (
    <div className="flex flex-col gap-5">
      <form
        className="panel flex flex-col gap-4 p-7 sm:p-8"
        onSubmit={(e) => {
          e.preventDefault();
          const n = String(new FormData(e.currentTarget).get("name")).trim();
          if (n) void run("name", () => updateUser({ name: n }), "Saved");
        }}
      >
        <h2 className="text-lg font-semibold">Your details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="a-name" className="mb-1.5 block text-sm font-medium">
              Name
            </label>
            <input
              id="a-name"
              name="name"
              defaultValue={name}
              required
              maxLength={60}
              autoComplete="name"
              className="field"
            />
          </div>
          <div>
            <label htmlFor="a-mail" className="mb-1.5 block text-sm font-medium">
              Email
            </label>
            <input id="a-mail" value={email} readOnly className="field bg-mist text-slate" />
          </div>
        </div>
        <Note at="name" />
        <button type="submit" disabled={busy} className="btn btn-plain self-start">
          Save name
        </button>
      </form>
      <form
        className="panel flex flex-col gap-4 p-7 sm:p-8"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget,
            f = new FormData(form);
          void run(
            "pass",
            () =>
              changePassword({
                currentPassword: String(f.get("old")),
                newPassword: String(f.get("new")),
                revokeOtherSessions: true,
              }),
            "Password changed. Other devices were signed out.",
          ).then((ok) => {
            if (ok) form.reset();
          });
        }}
      >
        <h2 className="text-lg font-semibold">Change password</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="a-old" className="mb-1.5 block text-sm font-medium">
              Current password
            </label>
            <input id="a-old" name="old" type="password" required autoComplete="current-password" className="field" />
          </div>
          <div>
            <label htmlFor="a-new" className="mb-1.5 block text-sm font-medium">
              New password
            </label>
            <input
              id="a-new"
              name="new"
              type="password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              className="field"
            />
          </div>
        </div>
        <Note at="pass" />
        <button type="submit" disabled={busy} className="btn btn-plain self-start">
          Change password
        </button>
      </form>
      <div className="flex flex-wrap gap-2 px-1">
        <button type="button" onClick={() => void signOut().then(leave, leave)} className="btn btn-plain">
          Sign out
        </button>
        <button type="button" onClick={() => d.current?.showModal()} className="btn btn-ghost text-alarm">
          Delete account
        </button>
      </div>
      <dialog
        ref={d}
        aria-labelledby="da-t"
        className="m-auto w-[min(440px,calc(100vw-24px))] rounded-[28px] bg-white p-7 shadow-float"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              "del",
              () => deleteUser({ password: String(new FormData(e.currentTarget).get("pw")) }),
              "Deleted",
            ).then((ok) => {
              if (ok) leave();
            });
          }}
        >
          <h2 id="da-t" className="text-xl font-semibold">
            Delete your account?
          </h2>
          <p className="mt-2 text-slate">
            Your projects, uploads, finished videos and credits will be removed for good.
          </p>
          <label htmlFor="da-p" className="mt-5 mb-1.5 block text-sm font-medium">
            Your password
          </label>
          <input id="da-p" name="pw" type="password" required autoComplete="current-password" className="field" />
          <div className="mt-2">
            <Note at="del" />
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => d.current?.close()} className="btn btn-plain">
              Keep my account
            </button>
            <button type="submit" disabled={busy} className="btn bg-alarm text-white hover:bg-[#96291f]">
              Delete account
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
