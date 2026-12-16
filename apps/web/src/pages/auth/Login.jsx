import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { ExaAuthShell, ExaButton, ExaField } from "../../components/ui";
import SmartAccessLogin from "./SmartAccessLogin.jsx";

function Login({ onSuccess, onCreateAccount, onForgotPassword, onOfflinePay }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginMessage, setLoginMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(false);
  const [showPasswordForm, setShowPasswordForm] = useState(true);
  const [requiresTwoFactor, setRequiresTwoFactor] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [legalConsent, setLegalConsent] = useState(false);
  const googleLoginStarted = useRef(false);
  const {
    user,
    login,
    pendingLegalDocuments,
    acceptLegalDocuments,
    logout,
    authLoading,
    authError,
    isGoogleAuthLoading,
    googleAuthError,
    isGoogleConfigured,
    startGoogleLogin,
  } = useAuth();
  const { t } = useLanguage();

  useEffect(() => {
    if (!user || !googleLoginStarted.current) return;
    googleLoginStarted.current = false;
    onSuccess?.();
  }, [user, onSuccess]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoginMessage("");

    const result = await login({ email, password, twoFactorCode: requiresTwoFactor ? twoFactorCode : undefined });
    if (result.code === "2FA_REQUIRED") {
      setRequiresTwoFactor(true);
      setTwoFactorCode("");
      return;
    }
    if (requiresTwoFactor && !result.success) setTwoFactorCode("");
    if (result.success) onSuccess?.();
  };

  const handleLegalAccept = async () => {
    const result = await acceptLegalDocuments();
    if (result.success) onSuccess?.();
  };

  if (pendingLegalDocuments.length) {
    return <ExaAuthShell title="Review updated legal documents" subtitle="Your sign-in is waiting for your confirmation of the current document versions.">
      <div className="space-y-4">
        <div className="rounded-xl border border-[var(--exa-border)] bg-[var(--exa-bg-tertiary)] p-3">
          <ul className="space-y-3">{pendingLegalDocuments.map((document) => <li key={document.id} className="flex flex-col gap-1 text-xs text-[var(--exa-text-secondary)]"><span className="font-semibold text-white">{document.title} · {document.version}</span><span>Region {document.region_code} · effective {document.effective_at ? new Date(document.effective_at).toLocaleDateString() : "date pending"}</span><a className="text-[var(--exa-gold-light)] underline" href={document.slug === "terms" ? "/terms" : document.slug === "privacy" ? "/privacy" : document.slug === "risk-disclosure" ? "/risk-disclosure" : `/legal/${document.slug}`} target="_blank" rel="noreferrer">Read this document</a></li>)}</ul>
        </div>
        <label className="flex items-start gap-3 text-xs leading-5 text-[var(--exa-text-muted)]"><input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--exa-gold)]" checked={legalConsent} onChange={(event) => setLegalConsent(event.target.checked)} /><span>I have reviewed the document versions listed above and agree to them.</span></label>
        <ExaButton type="button" loading={authLoading} disabled={!legalConsent || authLoading} onClick={handleLegalAccept} className="w-full">Accept and continue</ExaButton>
        <button type="button" onClick={logout} className="exa-focusable min-h-10 w-full text-xs text-[var(--exa-text-muted)] hover:text-white">Sign out</button>
        {authError ? <p role="alert" className="rounded-xl border border-rose-400/20 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{authError}</p> : null}
      </div>
    </ExaAuthShell>;
  }

  if (!showPasswordForm) {
    return (
      <SmartAccessLogin
        onPassword={() => setShowPasswordForm(true)}
        onCreateAccount={onCreateAccount}
        onForgotPassword={onForgotPassword}
        onOfflinePay={onOfflinePay}
      />
    );
  }

  return (
    <ExaAuthShell title={t("auth.loginTitle")} subtitle={t("auth.loginSubtitle")}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {requiresTwoFactor ? (
          <>
            <p className="text-sm text-[var(--exa-text-muted)]">Enter the six-digit code from your authenticator app to finish signing in as <strong className="text-white">{email}</strong>.</p>
            <ExaField label="Authenticator code">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="one-time-code"
                autoFocus
                value={twoFactorCode}
                onChange={(event) => setTwoFactorCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                aria-label="Six-digit authenticator code"
                required
              />
            </ExaField>
            <button type="button" onClick={() => { setRequiresTwoFactor(false); setTwoFactorCode(""); setPassword(""); }} className="exa-focusable min-h-9 text-xs text-[var(--exa-text-muted)] hover:text-white">Use a different account</button>
          </>
        ) : (
          <>
        <ExaField
          label={t("auth.email")}
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder={t("auth.emailPlaceholder")}
          autoComplete="email"
          required
        />

        <ExaField label={t("auth.password")}>
          <input
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={t("auth.password")}
            autoComplete="current-password"
            className="w-full bg-transparent text-sm text-[var(--exa-text-primary)] outline-none placeholder:text-[var(--exa-text-disabled)]"
            required
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            className="ml-3 text-[var(--exa-text-muted)] transition hover:text-[var(--exa-gold-light)] exa-focusable"
            aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
          >
            {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
          </button>
        </ExaField>

        <div className="flex items-center justify-between gap-3 text-xs text-[var(--exa-text-muted)]">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={remember}
              onChange={() => setRemember((prev) => !prev)}
              className="h-4 w-4 rounded border-[var(--exa-border)] bg-transparent accent-[var(--exa-gold)]"
            />
            {t("auth.rememberMe")}
          </label>
          <button
            type="button"
            onClick={onForgotPassword}
            className="font-semibold text-[var(--exa-gold-light)] underline decoration-[var(--exa-gold)]/40 underline-offset-4 transition hover:text-white exa-focusable"
          >
            {t("auth.forgotPassword")}
          </button>
        </div>
          </>
        )}

        <ExaButton type="submit" loading={authLoading} disabled={authLoading || (requiresTwoFactor && twoFactorCode.length !== 6)} className="w-full">
          {requiresTwoFactor ? "Verify and sign in" : t("auth.login")}
        </ExaButton>
      </form>

      {loginMessage ? <p className="mt-3 text-xs text-[var(--exa-text-muted)]">{loginMessage}</p> : null}
      {authError ? <p className="mt-3 rounded-2xl border border-rose-400/20 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{authError}</p> : null}

      <div className="mt-5 border-t border-[var(--exa-border-subtle)] pt-4">
        <button type="button" onClick={() => setShowPasswordForm(false)} aria-label="Open Smart Access and Offline ExaPay" className="exa-focusable flex min-h-[76px] w-full items-center gap-3 rounded-2xl border border-[var(--exa-border-active)] bg-[var(--exa-gold-surface)] px-4 py-3 text-left transition hover:bg-[var(--exa-surface-hover)]">
          <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[var(--exa-border-active)] text-[var(--exa-gold)]">◈</span>
          <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-[var(--exa-gold)]">Smart Access <span className="text-[var(--exa-text-muted)]">·</span> Offline ExaPay</span><span className="mt-1 block text-xs leading-5 text-[var(--exa-text-muted)]">Use your enrolled passcode or open offline ExaPay tools.</span></span>
          <span aria-hidden="true" className="text-lg text-[var(--exa-text-muted)]">›</span>
        </button>
      </div>


      <div className="my-6 flex items-center gap-3 text-xs text-[var(--exa-text-disabled)]">
        <div className="h-px flex-1 bg-[var(--exa-border-subtle)]" />
        {t("common.or")}
        <div className="h-px flex-1 bg-[var(--exa-border-subtle)]" />
      </div>

      <div className="space-y-3">
        <ExaButton
          type="button"
          variant="secondary"
          onClick={() => {
            googleLoginStarted.current = true;
            startGoogleLogin();
          }}
          disabled={isGoogleAuthLoading || !isGoogleConfigured}
          className="w-full"
        >
          {isGoogleAuthLoading ? (
            <span className="inline-flex items-center gap-2">
              <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
              {t("auth.connectingGoogle")}
            </span>
          ) : (
            t("auth.continueGoogle")
          )}
        </ExaButton>
        {googleAuthError ? <p className="text-xs text-rose-300">{googleAuthError}</p> : null}
        {!isGoogleConfigured ? <p className="text-xs text-[var(--exa-text-muted)]">Google sign-in is unavailable until ExaEarn Identity can verify it server-side.</p> : null}
        <ExaButton type="button" variant="secondary" onClick={onCreateAccount} className="w-full">
          {t("auth.createAccount")}
        </ExaButton>
      </div>
    </ExaAuthShell>
  );
}

export default Login;

