import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { z } from "zod";
import { api } from "../lib/api";
import { useAuthStore } from "../store/auth";

const email = z.email("Enter a valid email address.");
const password = z.string().min(12, "Use at least 12 characters.").max(128);
const loginSchema = z.object({ email, password });
const registerSchema = loginSchema.extend({ displayName: z.string().min(2).max(80) });
type LoginValues = z.infer<typeof loginSchema>;
type RegisterValues = z.infer<typeof registerSchema>;

function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle: string; children: React.ReactNode; footer: React.ReactNode }) {
  return <main className="grid min-h-screen place-items-center bg-[#090c14] px-5 py-10 text-slate-100">
    <div className="w-full max-w-md">
      <Link to="/" className="mb-8 flex items-center justify-center gap-2.5"><span className="grid size-9 place-items-center rounded-xl bg-indigo-500 text-white"><ShieldCheck size={20} /></span><span className="font-semibold text-white">CodeGuard <span className="text-indigo-300">AI</span></span></Link>
      <section className="rounded-2xl border border-white/[0.08] bg-[#11151f] p-7 shadow-2xl shadow-black/20 sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight text-white">{title}</h1><p className="mt-2 text-sm text-slate-400">{subtitle}</p>
        <div className="mt-7">{children}</div>
      </section>
      <p className="mt-5 text-center text-sm text-slate-500">{footer}</p>
      <p className="mt-8 text-center text-[11px] text-slate-600">Private source stays yours. AI review is opt-in.</p>
    </div>
  </main>;
}

function Field({ label, error, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  return <label className="mb-4 block text-sm font-medium text-slate-300">{label}<input {...props} className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-[#0a0e17] px-3.5 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-indigo-400/60 focus:ring-2 focus:ring-indigo-400/10" />{error && <span className="mt-1.5 block text-xs text-rose-300">{error}</span>}</label>;
}

function ErrorMessage({ message }: { message: string }) {
  return message ? <div role="alert" className="mb-4 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2.5 text-sm text-rose-200">{message}</div> : null;
}

export function LoginPage() {
  const [error, setError] = useState("");
  const user = useAuthStore((state) => state.user);
  const signIn = useAuthStore((state) => state.signIn);
  const navigate = useNavigate();
  const location = useLocation();
  const form = useForm<LoginValues>({ resolver: zodResolver(loginSchema), defaultValues: { email: "", password: "" } });
  if (user) return <Navigate to="/" replace />;
  return <AuthLayout title="Welcome back" subtitle="Sign in to continue to your code health workspace." footer={<>New to CodeGuard? <Link className="font-medium text-indigo-300 hover:text-indigo-200" to="/register">Create an account</Link></>}>
    <form onSubmit={form.handleSubmit(async (values) => { setError(""); try { await signIn(values.email, values.password); const from = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from; const destination = from?.pathname === "/workspaces/accept" ? `${from.pathname}${from.search?.startsWith("?") ? from.search : ""}` : "/"; navigate(destination, { replace: true }); } catch (cause) { const status = (cause as { response?: { status?: number } }).response?.status; setError(status === 403 ? "Verify your email address before signing in. Request a new verification link if needed." : "Email or password is incorrect, or sign in is temporarily unavailable."); } })}>
      <ErrorMessage message={error} />
      <Field label="Email address" type="email" autoComplete="email" placeholder="you@example.com" error={form.formState.errors.email?.message} {...form.register("email")} />
      <Field label="Password" type="password" autoComplete="current-password" placeholder="At least 12 characters" error={form.formState.errors.password?.message} {...form.register("password")} />
      <div className="-mt-1 mb-4 text-right"><Link className="text-xs text-indigo-300 hover:text-indigo-200" to="/forgot-password">Forgot password?</Link></div>
      <button disabled={form.formState.isSubmitting} className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-indigo-500 text-sm font-semibold text-white hover:bg-indigo-400 disabled:cursor-wait disabled:opacity-60">{form.formState.isSubmitting ? "Signing in..." : "Sign in"}<ArrowRight size={16} /></button>
    </form>
  </AuthLayout>;
}

export function RegisterPage() {
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const user = useAuthStore((state) => state.user);
  const register = useAuthStore((state) => state.register);
  const navigate = useNavigate();
  const form = useForm<RegisterValues>({ resolver: zodResolver(registerSchema), defaultValues: { displayName: "", email: "", password: "" } });
  if (user) return <Navigate to="/" replace />;
  return <AuthLayout title="Create your account" subtitle="Start reviewing code with clear, actionable findings." footer={<>Already have an account? <Link className="font-medium text-indigo-300 hover:text-indigo-200" to="/login">Sign in</Link></>}>
    <form onSubmit={form.handleSubmit(async (values) => { setError(""); setNotice(""); try { const requiresVerification = await register(values.email, values.password, values.displayName); if (requiresVerification) setNotice("Account created. Check your email to verify your address before signing in."); else navigate("/", { replace: true }); } catch (cause) { const status = (cause as { response?: { status?: number } }).response?.status; setError(status === 409 ? "An account with this email already exists." : "We could not create your account. Please try again."); } })}>
      <ErrorMessage message={error} />
      {notice && <div role="status" className="mb-4 rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] px-3 py-2.5 text-sm text-emerald-200">{notice}</div>}
      <Field label="Name" autoComplete="name" placeholder="Your name" error={form.formState.errors.displayName?.message} {...form.register("displayName")} />
      <Field label="Email address" type="email" autoComplete="email" placeholder="you@example.com" error={form.formState.errors.email?.message} {...form.register("email")} />
      <Field label="Password" type="password" autoComplete="new-password" placeholder="Use at least 12 characters" error={form.formState.errors.password?.message} {...form.register("password")} />
      <p className="mb-4 text-xs leading-relaxed text-slate-500">Your password is hashed before it is stored. External AI review remains disabled until you choose to enable it.</p>
      <button disabled={form.formState.isSubmitting} className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-indigo-500 text-sm font-semibold text-white hover:bg-indigo-400 disabled:cursor-wait disabled:opacity-60">{form.formState.isSubmitting ? "Creating account..." : "Create account"}<ArrowRight size={16} /></button>
    </form>
  </AuthLayout>;
}

const emailOnlySchema = z.object({ email });

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const form = useForm<{ email: string }>({ resolver: zodResolver(emailOnlySchema), defaultValues: { email: "" } });
  return <AuthLayout title="Reset your password" subtitle="We will send reset instructions if an account matches that email." footer={<>Remembered it? <Link className="font-medium text-indigo-300" to="/login">Return to sign in</Link></>}>
    {sent ? <div role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] p-3 text-sm text-emerald-200">If the account exists, password reset instructions will be sent.</div> : <form onSubmit={form.handleSubmit(async ({ email: address }) => { setError(""); try { await api.post("/auth/forgot-password", { email: address }); setSent(true); } catch { setError("Password reset is temporarily unavailable. Please try again."); } })}>
      <ErrorMessage message={error} />
      <Field label="Email address" type="email" autoComplete="email" placeholder="you@example.com" error={form.formState.errors.email?.message} {...form.register("email")} />
      <button disabled={form.formState.isSubmitting} className="mt-2 h-11 w-full rounded-lg bg-indigo-500 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-60">Send reset instructions</button>
    </form>}
  </AuthLayout>;
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const [state, setState] = useState<"idle" | "working" | "done" | "error">("idle");
  const token = params.get("token");
  return <AuthLayout title="Verify your email" subtitle="Confirm your email address to secure your CodeGuard account." footer={<>Need another link? <Link className="font-medium text-indigo-300" to="/login">Go to sign in</Link></>}>
    {state === "done" ? <div role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] p-3 text-sm text-emerald-200">Email verified. You can now sign in.</div> : <>
      {state === "error" && <ErrorMessage message="This verification link is invalid or expired. Request another verification email." />}
      <button disabled={!token || state === "working"} onClick={() => { if (!token) { setState("error"); return; } setState("working"); void api.post("/auth/verify-email", { token }).then(() => setState("done")).catch(() => setState("error")); }} className="h-11 w-full rounded-lg bg-indigo-500 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-60">{state === "working" ? "Verifying..." : "Verify email address"}</button>
    </>}
  </AuthLayout>;
}

const resetSchema = z.object({ password, confirmPassword: z.string() }).refine((values) => values.password === values.confirmPassword, { path: ["confirmPassword"], message: "Passwords must match." });

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const form = useForm<z.infer<typeof resetSchema>>({ resolver: zodResolver(resetSchema), defaultValues: { password: "", confirmPassword: "" } });
  const token = params.get("token");
  return <AuthLayout title="Choose a new password" subtitle="Use a unique password with at least 12 characters." footer={<>Back to <Link className="font-medium text-indigo-300" to="/login">sign in</Link></>}>
    {done ? <div role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] p-3 text-sm text-emerald-200">Password updated. Sign in with your new password.</div> : <form onSubmit={form.handleSubmit(async ({ password: nextPassword }) => { setError(""); if (!token) { setError("This reset link is invalid or expired."); return; } try { await api.post("/auth/reset-password", { token, password: nextPassword }); setDone(true); } catch { setError("This reset link is invalid or expired. Request a new one."); } })}>
      <ErrorMessage message={error} />
      <Field label="New password" type="password" autoComplete="new-password" placeholder="At least 12 characters" error={form.formState.errors.password?.message} {...form.register("password")} />
      <Field label="Confirm password" type="password" autoComplete="new-password" placeholder="Re-enter your password" error={form.formState.errors.confirmPassword?.message} {...form.register("confirmPassword")} />
      <button disabled={form.formState.isSubmitting} className="mt-2 h-11 w-full rounded-lg bg-indigo-500 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-60">Update password</button>
    </form>}
  </AuthLayout>;
}
