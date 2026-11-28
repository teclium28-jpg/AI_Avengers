import React, { useState } from "react";
import {
  Lock,
  ArrowRight,
  User,
  KeyRound,
  Building2,
  AlertCircle,
  Eye,
  EyeOff,
  HeartHandshake,
  SlidersHorizontal,
  Scale,
  Truck,
  ShieldCheck,
} from "lucide-react";
import { FairShareIcon } from "../components/brand/FairShareLogo";
import { useAuth } from "../context/AuthContext";

/** Sign-in choices are shown by role, not by person. */
const ROLES = [
  { username: "swayam", title: "Coordinator", detail: "Plans and publishes", Icon: SlidersHorizontal },
  { username: "sunita", title: "Depot Staff", detail: "Confirms deliveries", Icon: Building2 },
  { username: "farhan", title: "Community Partner", detail: "Sends requests", Icon: HeartHandshake },
] as const;

const POINTS = [
  { Icon: Scale, title: "Fair, whole-kit plans", text: "Each next kit goes to the area with the lowest share of its need." },
  { Icon: Truck, title: "Tracked to every family", text: "Sent, received and collected, with gaps flagged for review." },
  { Icon: ShieldCheck, title: "Every decision on record", text: "A receipt with a fingerprint that proves nothing was changed." },
];

export const LoginView: React.FC = () => {
  const { loginWithCredentials } = useAuth();

  const [selected, setSelected] = useState<string>("swayam");
  const [identifier, setIdentifier] = useState<string>("swayam");
  const [password, setPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const chooseRole = (username: string) => {
    setSelected(username);
    setIdentifier(username);
    setPassword("");
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const res = await loginWithCredentials(identifier, password);
      if (!res.success) setError(res.error || "Sign-in failed.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-[1.05fr_1fr] bg-[var(--fs-paper)] font-sans antialiased">
      {/* Story panel */}
      <section className="fs-hero-panel relative overflow-hidden text-white px-8 py-10 lg:px-14 lg:py-14 flex flex-col justify-between gap-10">
        <div className="flex items-center gap-3">
          <FairShareIcon size={40} />
          <span className="font-display text-2xl font-bold tracking-tight">FairShare</span>
        </div>

        <div className="space-y-6 max-w-xl">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-[11px] font-semibold tracking-wide uppercase text-[var(--fs-marigold)]">
            DataNova 2026 · Food relief
          </span>
          <h1 className="font-display text-4xl lg:text-5xl font-extrabold leading-[1.05] tracking-tight">
            Fair food.
            <br />
            <span className="text-[var(--fs-marigold)]">Clear decisions.</span>
          </h1>
          <p className="text-sm lg:text-base text-emerald-50/80 leading-relaxed">
            When there isn't enough food for everyone, FairShare splits it fairly, explains who is still short and why,
            and shows which change helps the people who need it most.
          </p>
          <ul className="grid gap-4 pt-2">
            {POINTS.map(({ Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <span className="shrink-0 w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center">
                  <Icon className="w-4 h-4 text-[var(--fs-marigold)]" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{title}</span>
                  <span className="block text-xs text-emerald-50/70">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-[11px] text-emerald-50/50">Sample data: real Indian district names, simulated quantities.</p>
      </section>

      {/* Sign-in panel */}
      <section className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md space-y-7">
          <div className="space-y-1.5">
            <h2 className="font-display text-3xl font-bold tracking-tight text-zinc-950">Sign in to FairShare</h2>
            <p className="text-sm text-zinc-500">Fair, explainable food allocation for relief coordinators</p>
          </div>

          {error && (
            <div role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-2">Sign in as</legend>
            <div className="grid grid-cols-3 gap-2">
              {ROLES.map(({ username, title, detail, Icon }) => {
                const active = selected === username;
                return (
                  <button
                    key={username}
                    type="button"
                    aria-pressed={active}
                    onClick={() => chooseRole(username)}
                    className={`rounded-2xl border p-3 text-left transition-all ${
                      active
                        ? "border-[var(--fs-forest)] bg-[var(--fs-forest)] text-white shadow-lg shadow-emerald-900/20"
                        : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:shadow-sm"
                    }`}
                  >
                    <Icon className={`w-4 h-4 mb-2 ${active ? "text-[var(--fs-marigold)]" : "text-emerald-700"}`} />
                    <span className="block text-xs font-bold leading-tight">{title}</span>
                    <span className={`block text-[10px] mt-0.5 leading-tight ${active ? "text-emerald-50/80" : "text-zinc-500"}`}>{detail}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-user" className="block text-xs font-semibold text-zinc-700 mb-1.5">Username or email</label>
              <div className="relative">
                <User className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-user"
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    const match = ROLES.find((r) => r.username === e.target.value.trim().toLowerCase());
                    if (match) setSelected(match.username);
                  }}
                  placeholder="e.g. swayam"
                  className="block w-full pl-10 pr-3 py-3 text-sm bg-white border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600/40 focus:border-emerald-600 text-zinc-900"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-semibold text-zinc-700 mb-1.5">Password</label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter access password"
                  className="block w-full pl-10 pr-11 py-3 text-sm bg-white border border-zinc-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600/40 focus:border-emerald-600 text-zinc-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-zinc-400 hover:text-zinc-700"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-bold text-[var(--fs-forest)] bg-[var(--fs-marigold)] hover:brightness-105 shadow-md shadow-amber-600/20 transition disabled:opacity-60"
            >
              <Lock className="w-4 h-4" />
              {isSubmitting ? "Signing in..." : "Sign In"}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <p className="text-xs text-zinc-500 border-t border-zinc-200 pt-4">
            Demo accounts for evaluation. In production, every sign-in is verified by the server.
          </p>
        </div>
      </section>
    </div>
  );
};
