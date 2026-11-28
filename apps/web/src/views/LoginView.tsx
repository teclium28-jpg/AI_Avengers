import React, { useState } from "react";
import { FairShareLogo } from "../components/brand/FairShareLogo";
import { useAuth, localDemo } from "../context/AuthContext";
export const LoginView: React.FC = () => {
  const auth = useAuth();
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [org, setOrg] = useState(auth.organizationId),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await auth.loginWithCredentials(
        email,
        password,
        org.trim(),
      );
      if (!result.success) setError(result.error ?? "Sign in failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="min-h-screen bg-zinc-50 flex items-center justify-center p-6">
      <form
        onSubmit={submit}
        className="w-full max-w-md bg-white border rounded-2xl p-8 space-y-5 shadow-sm"
      >
        <FairShareLogo size="lg" />
        <h1 className="text-xl font-bold">Sign in to FairShare</h1>
        <p className="text-sm text-zinc-600">
          Use your staff email and organization ID. Your permissions are
          verified by the server.
        </p>
        {localDemo && (
          <p className="p-3 bg-amber-50 text-sm">
            Synthetic local rehearsal: coordinator@example.test,
            operator@example.test or reviewer@example.test. Password: demo-only.
            No hosted data is used.
          </p>
        )}
        {(error || auth.error) && (
          <p role="alert" className="text-sm text-rose-700">
            {error || auth.error}
          </p>
        )}
        <label className="block text-sm">
          Staff email
          <input
            autoComplete="username"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="block w-full border rounded-lg p-2 mt-1"
          />
        </label>
        <label className="block text-sm">
          Password
          <input
            autoComplete="current-password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="block w-full border rounded-lg p-2 mt-1"
          />
        </label>
        {!localDemo && (
          <label className="block text-sm">
            Organization ID
            <input
              required
              value={org}
              onChange={(e) => setOrg(e.target.value)}
              placeholder="Organization UUID"
              className="block w-full border rounded-lg p-2 mt-1 font-mono"
            />
          </label>
        )}
        <button
          disabled={busy}
          className="w-full bg-emerald-700 text-white rounded-lg p-3 disabled:opacity-50"
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
};
