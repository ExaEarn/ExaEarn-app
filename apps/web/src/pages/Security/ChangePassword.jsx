import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";

function ChangePassword({ onBack, onBackToSettings }) {
  const { user, request } = useAuth();
  const [form, setForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
    twoFactorCode: "",
  });
  const [showPassword, setShowPassword] = useState({
    currentPassword: false,
    newPassword: false,
    confirmPassword: false,
  });
  const twoFactorEnabled = user?.two_factor_enabled === true || user?.two_factor_enabled === 1;
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState({});
  const [strength, setStrength] = useState({ score: 0, label: "Weak" });
  const [showSuccess, setShowSuccess] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setStrength(calculateStrength(form.newPassword));
      setErrors((prev) => ({ ...prev, ...validateForm(form, twoFactorEnabled) }));
    }, 260);
    return () => clearTimeout(timer);
  }, [form, twoFactorEnabled]);

  const requirements = useMemo(() => {
    const value = form.newPassword;
    return {
      minLength: value.length >= 10,
      lowerCase: /[a-z]/.test(value),
      upperCase: /[A-Z]/.test(value),
      number: /\d/.test(value),
      special: /[^\w\s]/.test(value),
    };
  }, [form.newPassword]);

  const hasAnyError = Object.values(errors).some(Boolean);
  const canSubmit =
    form.currentPassword &&
    form.newPassword &&
    form.confirmPassword &&
    (!twoFactorEnabled || /^\d{6}$/.test(form.twoFactorCode)) &&
    !hasAnyError &&
    !submitting;

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, form: "" }));
  };

  const submitChange = async (event) => {
    event.preventDefault();
    const nextErrors = validateForm(form, twoFactorEnabled);
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSubmitting(true);
    try {
      const response = await request("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          current_password: form.currentPassword,
          password: form.newPassword,
          password_confirmation: form.confirmPassword,
          two_factor_code: twoFactorEnabled ? form.twoFactorCode : undefined,
        }),
      });
      if (response?.success !== true) {
        throw new Error(response?.message || "The password change was not confirmed by the account API.");
      }

      setErrors({});
      setShowSuccess(true);
      setForm({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
        twoFactorCode: "",
      });
    } catch (error) {
      setErrors((prev) => ({ ...prev, form: error instanceof Error ? error.message : "Failed to update password. Please try again." }));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[var(--exa-bg-primary)] text-white">
      <header
        className="sticky top-0 z-30 border-b border-[var(--exa-border)] bg-[var(--exa-surface-elevated)] backdrop-blur"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <div className="mx-auto w-full max-w-2xl px-4 pb-3 pt-3 sm:px-6">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={onBack}
              className="rounded-xl border border-[var(--exa-border)] bg-[var(--exa-surface-hover)] p-2 text-[var(--exa-text-secondary)] hover:border-[var(--exa-border-active)]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-lg font-semibold text-[var(--exa-text-primary)] sm:text-xl">Change Password</h1>
              <p className="text-xs text-[var(--exa-text-muted)] sm:text-sm">Update your account password securely</p>
            </div>
          </div>
        </div>
      </header>

      <section className="mx-auto w-full max-w-2xl px-4 pb-8 pt-5 sm:px-6">
        <div className="mb-4 space-y-2">
          <div className="rounded-2xl border border-[var(--exa-border-active)] bg-[var(--exa-gold-surface)] p-3 text-sm text-[var(--exa-text-secondary)]">
            <p className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--exa-gold-light)]" />
              For your security, choose a strong and unique password.
            </p>
          </div>
          <div className="rounded-2xl border border-[#EF4444]/35 bg-[#EF4444]/10 p-3 text-sm text-[#FECACA]">
            <p className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#F87171]" />
              Your current password is checked by the account API and is not stored by this page.
            </p>
          </div>
        </div>

        <form onSubmit={submitChange} className="rounded-2xl border border-[var(--exa-border)] bg-[var(--exa-surface)] p-4 shadow-[var(--exa-shadow-panel)]">
          <PasswordField
            label="Current Password"
            value={form.currentPassword}
            onChange={(value) => updateField("currentPassword", value)}
            visible={showPassword.currentPassword}
            onToggle={() => setShowPassword((prev) => ({ ...prev, currentPassword: !prev.currentPassword }))}
            error={errors.currentPassword}
          />
          <PasswordField
            label="New Password"
            value={form.newPassword}
            onChange={(value) => updateField("newPassword", value)}
            visible={showPassword.newPassword}
            onToggle={() => setShowPassword((prev) => ({ ...prev, newPassword: !prev.newPassword }))}
            error={errors.newPassword}
          />
          <PasswordField
            label="Confirm New Password"
            value={form.confirmPassword}
            onChange={(value) => updateField("confirmPassword", value)}
            visible={showPassword.confirmPassword}
            onToggle={() => setShowPassword((prev) => ({ ...prev, confirmPassword: !prev.confirmPassword }))}
            error={errors.confirmPassword}
          />

          <section className="mb-4 rounded-xl border border-[var(--exa-border)] bg-[var(--exa-bg-tertiary)] p-3">
            <div className="mb-2 flex items-center justify-between text-sm">
              <p className="text-[var(--exa-text-secondary)]">Password Strength</p>
              <p className={`${strength.score >= 4 ? "text-[#86EFAC]" : strength.score >= 3 ? "text-[#FDE68A]" : "text-[#FCA5A5]"}`}>
                {strength.label}
              </p>
            </div>
            <div className="mb-3 h-2 overflow-hidden rounded-full bg-[var(--exa-surface-hover)]">
              <div
                className={`h-full transition-all ${
                  strength.score >= 4 ? "bg-[#22C55E]" : strength.score >= 3 ? "bg-[#F59E0B]" : "bg-[#EF4444]"
                }`}
                style={{ width: `${(strength.score / 5) * 100}%` }}
              />
            </div>
            <ul className="space-y-1 text-xs text-[var(--exa-text-muted)]">
              <RequirementRow ok={requirements.minLength} label="Minimum 10 characters" />
              <RequirementRow ok={requirements.lowerCase} label="At least one lowercase letter" />
              <RequirementRow ok={requirements.upperCase} label="At least one uppercase letter" />
              <RequirementRow ok={requirements.number} label="At least one number" />
              <RequirementRow ok={requirements.special} label="At least one special character" />
            </ul>
          </section>

          {twoFactorEnabled ? (
            <section className="mb-4 rounded-xl border border-[var(--exa-border)] bg-[var(--exa-bg-tertiary)] p-3">
              <p className="mb-2 text-sm text-[var(--exa-text-secondary)]">Authenticator verification</p>
                <input
                  value={form.twoFactorCode}
                  onChange={(e) => updateField("twoFactorCode", e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="Enter current 6-digit code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  className={`h-10 flex-1 rounded-xl border bg-[var(--exa-surface-hover)] px-3 text-sm outline-none ${
                    errors.twoFactorCode ? "border-[#EF4444]/65" : "border-[var(--exa-border)] focus:border-[var(--exa-border-active)]"
                  }`}
                />
              {errors.twoFactorCode ? <p className="mt-1 text-xs text-[#FCA5A5]">{errors.twoFactorCode}</p> : null}
            </section>
          ) : null}

          <p className="mb-4 text-xs leading-5 text-[var(--exa-text-muted)]">After a successful update, other active sessions are revoked. This device stays signed in.</p>

          {errors.form ? <p className="mb-3 text-sm text-[#FCA5A5]">{errors.form}</p> : null}

          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl exa-button-primary py-3 text-sm font-semibold text-[var(--exa-gold-contrast)] shadow-[var(--exa-shadow-gold)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <LockKeyhole className="h-4 w-4" />}
            {submitting ? "Updating..." : "Save Changes"}
          </button>
        </form>
      </section>

      {showSuccess ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[var(--exa-border-active)] bg-[var(--exa-surface)] p-5 text-center">
            <ShieldCheck className="mx-auto h-8 w-8 text-[var(--exa-gold-light)]" />
            <h3 className="mt-2 text-lg font-semibold text-[var(--exa-text-primary)]">Password Updated Successfully</h3>
            <p className="mt-1 text-sm text-[var(--exa-text-muted)]">If this wasn&apos;t you, contact support immediately.</p>
            <button
              type="button"
              onClick={() => {
                setShowSuccess(false);
                onBackToSettings?.();
              }}
              className="mt-4 w-full rounded-xl exa-button-primary py-2.5 text-sm font-semibold text-[var(--exa-gold-contrast)]"
            >
              Return
            </button>
          </div>
        </div>
      ) : null}
    </main>
  );
}

function PasswordField({ label, value, onChange, visible, onToggle, error }) {
  return (
    <label className="mb-3 block">
      <span className="mb-1.5 block text-sm text-[var(--exa-text-secondary)]">{label}</span>
      <div className={`flex items-center rounded-xl border bg-[var(--exa-surface-hover)] px-3 ${error ? "border-[#EF4444]/65" : "border-[var(--exa-border)] focus-within:border-[var(--exa-border-active)]"}`}>
        <input
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={label === "Current Password" ? "current-password" : "new-password"}
          autoCapitalize="none"
          autoCorrect="off"
          className="h-10 flex-1 bg-transparent text-sm outline-none"
        />
        <button type="button" onClick={onToggle} className="text-[var(--exa-text-muted)] hover:text-[var(--exa-text-secondary)]">
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {error ? <p className="mt-1 text-xs text-[#FCA5A5]">{error}</p> : null}
    </label>
  );
}

function RequirementRow({ ok, label }) {
  return (
    <li className={`flex items-center gap-1 ${ok ? "text-[#86EFAC]" : "text-[var(--exa-text-muted)]"}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${ok ? "bg-[#22C55E]" : "bg-[#6B7280]"}`} />
      {label}
    </li>
  );
}

function calculateStrength(password) {
  let score = 0;
  if (password.length >= 10) score += 1;
  if (/[a-z]/.test(password)) score += 1;
  if (/[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^\w\s]/.test(password)) score += 1;

  if (score <= 2) return { score, label: "Weak" };
  if (score <= 4) return { score, label: "Medium" };
  return { score, label: "Strong" };
}

function validateForm(form, twoFactorEnabled) {
  const next = {};
  next.currentPassword = form.currentPassword ? "" : "Current password is required.";
  next.newPassword = "";
  next.confirmPassword = "";
  next.twoFactorCode = "";

  if (!form.newPassword) next.newPassword = "New password is required.";
  if (form.newPassword && form.newPassword.length < 10) next.newPassword = "Password must be at least 10 characters.";
  if (form.newPassword && !/[a-z]/.test(form.newPassword)) next.newPassword = "Include at least one lowercase letter.";
  if (form.newPassword && !/[A-Z]/.test(form.newPassword)) next.newPassword = "Include at least one uppercase letter.";
  if (form.newPassword && !/\d/.test(form.newPassword)) next.newPassword = "Include at least one number.";
  if (form.newPassword && !/[^\w\s]/.test(form.newPassword)) next.newPassword = "Include at least one special character.";
  if (form.newPassword && form.newPassword === form.currentPassword) next.newPassword = "New password must be different from your current password.";

  if (!form.confirmPassword) next.confirmPassword = "Please confirm your new password.";
  if (form.confirmPassword && form.confirmPassword !== form.newPassword) {
    next.confirmPassword = "Passwords do not match.";
  }

  if (twoFactorEnabled && !/^\d{6}$/.test(form.twoFactorCode)) {
    next.twoFactorCode = "A valid 6-digit 2FA code is required.";
  }

  return next;
}

export default ChangePassword;

