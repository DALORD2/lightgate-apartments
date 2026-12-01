import { useEffect, useState } from "react";
import { apiRequest } from "./api";
import AdminDashboard from "./AdminDashboard";
import "./AdminAuth.css";

async function readJson(response) {
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }

  if (!response.ok)
    throw new Error(data.error || "The request could not be completed.");
  return data;
}

async function postJson(path, data) {
  const response = await apiRequest(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return readJson(response);
}

function AdminAuth() {
  const signupPage = window.location.pathname === "/admin/signup";
  const inviteToken =
    new URLSearchParams(window.location.search).get("invite") || "";
  const [step, setStep] = useState(signupPage ? "signup" : "login");
  const [admin, setAdmin] = useState(null);
  const [setup, setSetup] = useState(null);
  const [recoveryCodes, setRecoveryCodes] = useState([]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteUrl, setInviteUrl] = useState("");
  const [error, setError] = useState(
    signupPage && !inviteToken ? "An invitation link is required." : "",
  );
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let active = true;

    async function checkSession() {
      try {
        const response = await apiRequest("/api/auth/me");
        if (response.status === 401) return;
        const data = await readJson(response);
        if (active) {
          setAdmin(data.admin);
          setStep("admin");
        }
      } catch (requestError) {
        if (active) setError(requestError.message);
      } finally {
        if (active) setCheckingSession(false);
      }
    }

    checkSession();
    return () => {
      active = false;
    };
  }, []);

  async function loadAuthenticatorSetup() {
    const response = await apiRequest("/api/auth/totp/setup");
    const data = await readJson(response);
    setSetup(data);
    setStep("setup");
  }

  async function handleLogin(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await postJson("/api/auth/login", { email, password });
      if (data.next === "authenticator_setup") {
        await loadAuthenticatorSetup();
      } else {
        setStep("totp");
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSignup(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await postJson("/api/auth/signup", { email, password, inviteToken });
      await loadAuthenticatorSetup();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAuthenticatorSetup(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await postJson("/api/auth/totp/setup/verify", { code });
      setAdmin(data.admin);
      setRecoveryCodes(data.recoveryCodes);
      setStep("admin");
      setCode("");
      setNotice(
        "Authenticator enabled. Save these recovery codes somewhere safe; they are shown only once.",
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAuthenticatorLogin(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await postJson(
        "/api/auth/totp/verify",
        useRecoveryCode ? { recoveryCode: code } : { code },
      );
      setAdmin(data.admin);
      setStep("admin");
      setCode("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleInvitation(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await postJson("/api/admin/invitations", {
        email: inviteEmail,
      });
      setInviteUrl(data.inviteUrl);
      setInviteEmail("");
      setNotice(
        "Invitation created. Copy this link and send it to the new admin.",
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function copyInvitation() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setNotice("Invitation link copied.");
    } catch (requestError) {
      setError(`Could not copy the link: ${requestError.message}`);
    }
  }

  async function copyRecoveryCodes() {
    try {
      await navigator.clipboard.writeText(recoveryCodes.join("\n"));
      setNotice("Recovery codes copied.");
    } catch (requestError) {
      setError(`Could not copy the codes: ${requestError.message}`);
    }
  }

  async function handleLogout() {
    setBusy(true);
    setError("");
    try {
      const response = await apiRequest("/api/auth/logout", { method: "POST" });
      await readJson(response);
      setAdmin(null);
      setRecoveryCodes([]);
      setInviteUrl("");
      setStep("login");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  if (step === "admin" && admin) {
    return (
      <AdminDashboard
        admin={admin}
        recoveryCodes={recoveryCodes}
        onCopyRecoveryCodes={copyRecoveryCodes}
        onDismissRecoveryCodes={() => setRecoveryCodes([])}
        inviteEmail={inviteEmail}
        onInviteEmailChange={setInviteEmail}
        inviteUrl={inviteUrl}
        onInvite={handleInvitation}
        onCopyInvitation={copyInvitation}
        onLogout={handleLogout}
        busy={busy}
        error={error}
        notice={notice}
      />
    );
  }

  const title =
    step === "signup"
      ? "Create your admin account"
      : step === "setup"
        ? "Set up your authenticator"
        : step === "totp"
          ? "Verify it’s you"
          : step === "admin"
            ? "Admin access"
            : "Welcome back";

  return (
    <main className="admin-auth-shell">
      <section className="admin-auth-card" aria-labelledby="admin-auth-title">
        <a
          className="admin-auth-brand"
          href="/"
          aria-label="Lightgate Apartments home"
        >
          <span className="admin-auth-monogram">
            L<span>G</span>
          </span>
          <span>
            LIGHTGATE<small>APARTMENTS</small>
          </span>
        </a>
        {checkingSession ? (
          <p className="admin-auth-muted" role="status">
            Checking your admin session…
          </p>
        ) : (
          <>
            <p className="admin-auth-eyebrow">LIGHTGATE APARTMENTS · ADMIN</p>
            <h1 id="admin-auth-title">{title}</h1>
            {error && (
              <p className="admin-auth-error" role="alert">
                {error}
              </p>
            )}
            {notice && (
              <p className="admin-auth-notice" role="status">
                {notice}
              </p>
            )}

            {step === "login" && (
              <form className="admin-auth-form" onSubmit={handleLogin}>
                <label>
                  Email
                  <input
                    type="email"
                    autoComplete="username"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
                <label>
                  Password
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </label>
                <button type="submit" disabled={busy}>
                  {busy ? "Signing in…" : "Continue"}
                </button>
                <p className="admin-auth-muted">
                  Authenticator verification is required after your password.
                </p>
              </form>
            )}

            {step === "signup" && (
              <form className="admin-auth-form" onSubmit={handleSignup}>
                <p className="admin-auth-muted">
                  Admin accounts are invitation-only. Your invitation expires
                  after 24 hours.
                </p>
                <label>
                  Invited email
                  <input
                    type="email"
                    autoComplete="username"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
                <label>
                  Password
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength="12"
                    maxLength="72"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </label>
                <button type="submit" disabled={busy || !inviteToken}>
                  {busy ? "Creating account…" : "Create account"}
                </button>
                <a className="admin-auth-link" href="/admin/login">
                  Back to admin sign in
                </a>
              </form>
            )}

            {step === "setup" && setup && (
              <form
                className="admin-auth-form"
                onSubmit={handleAuthenticatorSetup}
              >
                <p className="admin-auth-muted">
                  Scan this QR code with an authenticator app, then enter its
                  current six-digit code.
                </p>
                <img
                  className="admin-auth-qr"
                  src={setup.qrCodeDataUrl}
                  alt="Authenticator setup QR code"
                />
                <p className="admin-auth-secret">
                  Can’t scan? Enter this key manually:{" "}
                  <strong>{setup.secret}</strong>
                </p>
                <label>
                  Six-digit code
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength="6"
                    required
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                  />
                </label>
                <button type="submit" disabled={busy}>
                  {busy ? "Verifying…" : "Enable authenticator"}
                </button>
              </form>
            )}

            {step === "totp" && (
              <form
                className="admin-auth-form"
                onSubmit={handleAuthenticatorLogin}
              >
                <p className="admin-auth-muted">
                  Enter the code from your authenticator app
                  {useRecoveryCode ? " or a recovery code" : ""}.
                </p>
                <label>
                  {useRecoveryCode ? "Recovery code" : "Six-digit code"}
                  <input
                    type="text"
                    inputMode={useRecoveryCode ? "text" : "numeric"}
                    autoComplete="one-time-code"
                    required
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                  />
                </label>
                <button type="submit" disabled={busy}>
                  {busy ? "Verifying…" : "Verify and sign in"}
                </button>
                <button
                  className="admin-auth-secondary"
                  type="button"
                  onClick={() => {
                    setUseRecoveryCode(!useRecoveryCode);
                    setCode("");
                  }}
                >
                  {useRecoveryCode
                    ? "Use authenticator code"
                    : "Use a recovery code"}
                </button>
              </form>
            )}
          </>
        )}
      </section>
    </main>
  );
}

export default AdminAuth;
