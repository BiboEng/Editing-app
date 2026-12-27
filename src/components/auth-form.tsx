"use client";
import { useId, useState } from "react";
import { signIn, signUp } from "@/lib/auth-client";

/** One form for both. The same form sits on its own page and in the dialog over the composer. */
export function AuthForm({
  mode: first,
  credits,
  onDone,
  inDialog,
}: {
  mode: "in" | "up";
  credits: number;
  onDone: () => void;
  inDialog?: boolean;
}) {
  const [mode, setMode] = useState(first),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    id = useId(),
    up = mode === "up";
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      email = String(f.get("email")).trim(),
      password = String(f.get("password"));
    setError("");
    if (up && password.length < 8) {
      setError("Use at least 8 characters for your password.");
      return;
    }
    setBusy(true);
    try {
      const r = up
        ? await signUp.email({ email, password, name: String(f.get("name") || email.split("@")[0]).trim() })
        : await signIn.email({ email, password });
      if (r.error) {
        const c = r.error.code ?? "";
        setError(
          r.error.status === 429
            ? "Too many tries. Wait a minute, then try again."
            : /ALREADY_EXISTS|USER_ALREADY/.test(c)
              ? "There's already an account with this email. Sign in instead."
              : /INVALID_EMAIL_OR_PASSWORD/.test(c)
                ? "That email and password don't match."
                : /INVALID_EMAIL/.test(c)
                  ? "That doesn't look like an email address."
                  : r.error.message || "That didn't work. Please try again.",
        );
        setBusy(false);
        return;
      }
      onDone();
    } catch {
      setError("Can't reach the server. Check your connection and try again.");
      setBusy(false);
    }
  }
  const H = inDialog ? "h2" : "h1";
  return (
    <div>
      <H className="text-[26px] font-semibold">{up ? "Create your account" : "Sign in"}</H>
      <p className="mt-1.5 text-slate">
        {up ? `You start with ${credits} free credits, enough for about ${credits} minutes of video.` : "Welcome back."}
      </p>
      <form onSubmit={submit} className="mt-6 flex flex-col gap-4" noValidate={false}>
        {up && (
          <div>
            <label htmlFor={`${id}n`} className="mb-1.5 block text-sm font-medium">
              Name
            </label>
            <input id={`${id}n`} name="name" autoComplete="name" maxLength={60} className="field" />
          </div>
        )}
        <div>
          <label htmlFor={`${id}e`} className="mb-1.5 block text-sm font-medium">
            Email
          </label>
          <input
            id={`${id}e`}
            name="email"
            type="email"
            required
            autoComplete="email"
            className="field"
            aria-invalid={!!error}
            aria-describedby={error ? `${id}x` : undefined}
          />
        </div>
        <div>
          <label htmlFor={`${id}p`} className="mb-1.5 block text-sm font-medium">
            Password
          </label>
          <input
            id={`${id}p`}
            name="password"
            type="password"
            required
            minLength={up ? 8 : 1}
            maxLength={128}
            autoComplete={up ? "new-password" : "current-password"}
            className="field"
            aria-invalid={!!error}
          />
          {up && <p className="mt-1.5 text-sm text-slate">At least 8 characters.</p>}
        </div>
        {error && (
          <p id={`${id}x`} role="alert" className="text-sm text-alarm">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="btn btn-main mt-1">
          {busy ? (up ? "Creating your account" : "Signing in") : up ? "Create account" : "Sign in"}
        </button>
      </form>
      <p className="mt-5 text-center text-sm text-slate">
        {up ? "Already have an account?" : "New here?"}{" "}
        <button
          type="button"
          onClick={() => {
            setMode(up ? "in" : "up");
            setError("");
          }}
          className="font-medium text-graphite underline decoration-line decoration-2 underline-offset-4 hover:decoration-slate"
        >
          {up ? "Sign in" : "Create an account"}
        </button>
      </p>
    </div>
  );
}
