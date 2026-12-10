import React, { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { apiRequest } from "./api";
import "./styles.css";
import "./overrides.css";

function AdminGate() {
  const [status, setStatus] = useState("checking");
  const [error, setError] = useState("");
  const [userId, setUserId] = useState("");

  const verifySession = useCallback(async () => {
    setStatus("checking");
    setError("");
    try {
      const session = await apiRequest("/auth/session");
      setUserId(session.user.id);
      setStatus("authenticated");
    } catch (requestError) {
      if (requestError.status === 401) {
        window.location.replace("/login.html");
        return;
      }
      setError(requestError.status === 503
        ? requestError.message
        : "Cannot verify your admin session. Check that the backend is running.");
      setStatus("error");
    }
  }, []);

  useEffect(() => { verifySession(); }, [verifySession]);

  const logout = async () => {
    await apiRequest("/auth/logout", { method: "POST" });
    window.location.replace("/login.html");
  };

  if (status === "authenticated") {
    return <App initialMode="Admin" standalone currentUser={userId} onLogout={logout}/>;
  }
  if (status === "checking") {
    return <main className="auth-page"><div className="auth-message" role="status">Verifying administrator access…</div></main>;
  }
  return <main className="auth-page"><section className="auth-card auth-error-block" role="alert"><div className="auth-brand"><div className="auth-brand-mark">T</div><span>TRIMURYA<small>LOGISTICS</small></span></div><h1>Admin access unavailable</h1><p>{error}</p><button className="btn-primary" onClick={verifySession}>Try again</button><a href="/login.html">Go to login</a></section></main>;
}

createRoot(document.getElementById("root")).render(<React.StrictMode><AdminGate/></React.StrictMode>);
