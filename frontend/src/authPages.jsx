import { useEffect, useState } from "react";
import { ArrowRight, KeyRound, LockKeyhole, ShieldCheck, UserRound } from "lucide-react";
import { apiRequest } from "./api";

export function LoginPage() {
  const [userId, setUserId] = useState("admin");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState("checking");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      apiRequest("/auth/session"),
      apiRequest("/auth/rider/session")
    ]).then(results => {
      if (!active) return;
      if (results[0].status === "fulfilled") {
        window.location.replace("/admin.html");
        return;
      }
      if (results[1].status === "fulfilled") {
        window.location.replace("/rider.html");
        return;
      }
      const unexpectedError = results
        .filter(result => result.status === "rejected")
        .map(result => result.reason)
        .find(requestError => requestError.status !== 401);
      if (unexpectedError && results.every(result => result.status === "rejected")) {
        setError(getAuthError(unexpectedError));
        setStatus("error");
        return;
      }
      setStatus("ready");
    });
    return () => { active = false; };
  }, []);

  const submit = async event => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    const riderLogin = isRiderMobile(userId);
    try {
      await apiRequest(riderLogin ? "/auth/rider/login" : "/auth/login", {
        method: "POST",
        body: JSON.stringify({ userId, password })
      });
      window.location.replace(riderLogin ? "/rider.html" : "/admin.html");
    } catch (requestError) {
      setError(requestError.status === 401
        ? `${riderLogin ? "Mobile number" : "User ID"} or password is incorrect.`
        : getAuthError(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  const retry = () => {
    setStatus("checking");
    setError("");
    window.location.reload();
  };

  return <main className="auth-page"><section className="auth-card" aria-labelledby="auth-login-title">
    <div className="auth-brand"><div className="auth-brand-mark">T</div><span>TRIMURYA<small>LOGISTICS</small></span></div>
    <div className="auth-intro"><span className="auth-kicker"><ShieldCheck size={14}/>SECURE ACCESS</span><h1 id="auth-login-title">Welcome back</h1><p>Sign in with your Admin ID or registered Rider mobile.</p></div>
    {status === "checking" ? <div className="auth-message" role="status">Checking your session…</div>
      : status === "error" ? <div className="auth-error-block" role="alert"><p>{error}</p><button className="btn-primary" onClick={retry}>Retry connection <ArrowRight size={15}/></button></div>
        : <form className="auth-form" onSubmit={submit}>
          <label className="auth-field"><span>User ID / mobile number</span><div><UserRound size={16}/><input autoComplete="username" required value={userId} onChange={event => setUserId(event.target.value)} placeholder="Enter your ID or mobile number"/></div></label>
          <label className="auth-field"><span>Password</span><div><KeyRound size={16}/><input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} placeholder="Enter your password"/></div></label>
          {error && <p className="auth-error" role="alert"><LockKeyhole size={14}/>{error}</p>}
          <button className="btn-primary auth-submit" disabled={submitting}>{submitting ? "Signing in…" : "Sign in"} {!submitting && <ArrowRight size={16}/>}</button>
        </form>}
    <p className="auth-footnote"><LockKeyhole size={13}/> Credentials are configured by the server administrator.</p>
  </section><div className="auth-copyright">© {new Date().getFullYear()} Trimurya Logistics · Secure sign-in</div></main>;
}

function isRiderMobile(value) {
  const trimmed = String(value || "").trim();
  const digits = trimmed.replace(/\D/g, "");
  return /^[+\d()\s-]+$/.test(trimmed) && (digits.length === 10 || (digits.length === 12 && digits.startsWith("91")));
}

function getAuthError(error) {
  if (error.status === 503 || error.status === 404) return error.message;
  return "Cannot connect to the authentication server. Start the backend and try again.";
}
