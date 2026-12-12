"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ShieldCheckIcon, SosBeaconIcon } from "@/components/ui/Icons";
import { apiClient } from "@/lib/api/client";
import { normalizeApiError } from "@/lib/api/errors";
import type { OperatorProfileKey } from "@/lib/auth/constants";
import { isLocalhostHostname } from "@/lib/auth/localhostGuard";

interface LocalhostRoleOption {
  profile: OperatorProfileKey;
  email: string;
  label: string;
  shortLabel: string;
  isDeniedTest: boolean;
}

const LOCALHOST_ROLE_OPTIONS: readonly LocalhostRoleOption[] = [
  {
    profile: "operator_lumajang",
    email: "operator.lumajang@cuak.id",
    label: "Operator Jawa Timur (Kab. Lumajang & Malang)",
    shortLabel: "Operator Lumajang & Malang",
    isDeniedTest: false,
  },
  {
    profile: "operator_sleman",
    email: "operator.sleman@cuak.id",
    label: "Operator DIY (Khusus Kab. Sleman)",
    shortLabel: "Operator Sleman",
    isDeniedTest: false,
  },
  {
    profile: "mobile_denied",
    email: "warga.mobile@cuak.id",
    label: "Akun Mobile Biasa (Harus Ditolak 403)",
    shortLabel: "Akun Mobile Biasa",
    isDeniedTest: true,
  },
];

export function LoginForm({
  sessionExpired,
  allowLocalhostAutoLogin,
  isLiveBackend = false,
}: {
  sessionExpired: boolean;
  allowLocalhostAutoLogin: boolean;
  isLiveBackend?: boolean;
}) {
  const canAutoLogin = allowLocalhostAutoLogin && !isLiveBackend;
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [passcode, setPasscode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [activeAutoLogin, setActiveAutoLogin] =
    useState<OperatorProfileKey | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    sessionExpired ? "Sesi operator berakhir. Silakan masuk kembali." : null
  );

  async function handleLocalhostAutoLogin(option: LocalhostRoleOption) {
    if (!canAutoLogin || submitting) return;
    if (
      typeof window !== "undefined" &&
      !isLocalhostHostname(window.location.hostname)
    ) {
      return;
    }

    setIdentifier(option.email);
    setErrorMessage(null);
    setSubmitting(true);
    setActiveAutoLogin(option.profile);

    try {
      await apiClient.post("/auth/login", {
        autoLogin: true,
        scenarioProfile: option.profile,
      });
      router.push("/dashboard");
      router.refresh();
    } catch (error: unknown) {
      const normalized = normalizeApiError(
        error,
        "Gagal auto-login. Periksa kembali hak akses peran atau lingkungan localhost."
      );
      setErrorMessage(normalized.message);
      setSubmitting(false);
      setActiveAutoLogin(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setErrorMessage(null);
    const minIdentifierLen = isLiveBackend ? 1 : 3;
    const minPasscodeLen = isLiveBackend ? 1 : 6;
    if (identifier.trim().length < minIdentifierLen) {
      setErrorMessage(
        isLiveBackend
          ? "Masukkan username atau email operator."
          : "Masukkan email atau username operator minimal 3 karakter."
      );
      return;
    }
    if (passcode.length < minPasscodeLen) {
      setErrorMessage(
        isLiveBackend
          ? "Kata sandi wajib diisi."
          : "Kata sandi wajib diisi minimal 6 karakter."
      );
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.post("/auth/login", {
        identifier: identifier.trim(),
        passcode,
      });
      router.push("/dashboard");
      router.refresh();
    } catch (error: unknown) {
      const normalized = normalizeApiError(
        error,
        "Gagal masuk. Periksa kembali kredensial atau hak akses Anda."
      );
      setErrorMessage(normalized.message);
      setSubmitting(false);
    }
  }

  return (
    <div className="cuak-card border-t-[3px] border-t-primary p-6 sm:p-8">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-primary-strong font-mono text-sm font-bold text-white shadow-[0_6px_16px_-4px_rgba(236,101,43,0.45)]"
        >
          CK
        </span>
        <div>
          <h1 className="text-xl font-bold text-navy">CUAK Command Center</h1>
          <p className="text-xs font-medium text-muted">
            Portal Operator Pemantauan &amp; Broadcast Kebencanaan
          </p>
        </div>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-lg border border-status-sos/30 bg-status-sos-soft p-3 text-sm font-medium text-status-sos"
        >
          <SosBeaconIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
        <div>
          <label
            htmlFor="login-identifier"
            className="block text-sm font-semibold text-navy"
          >
            Email atau Username Operator
          </label>
          <input
            id="login-identifier"
            name="identifier"
            type="text"
            autoComplete="username"
            required
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder={
              isLiveBackend
                ? "Username operator"
                : "operator.wilayah@cuak.id"
            }
            className="mt-1.5 min-h-11 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-navy placeholder:text-muted focus:border-navy"
          />
        </div>

        <div>
          <label
            htmlFor="login-passcode"
            className="block text-sm font-semibold text-navy"
          >
            Kata Sandi
          </label>
          <input
            id="login-passcode"
            name="passcode"
            type="password"
            autoComplete="current-password"
            required
            minLength={isLiveBackend ? 1 : 6}
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder={
              isLiveBackend
                ? "Masukkan kata sandi operator"
                : "Minimal 6 karakter"
            }
            className="mt-1.5 min-h-11 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-navy placeholder:text-muted focus:border-navy"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="cuak-btn-primary inline-flex min-h-11 w-full items-center justify-center px-4 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? "Memverifikasi Sesi..." : "Masuk ke Command Center"}
        </button>
      </form>

      {canAutoLogin ? (
        <div className="cuak-inset mt-5 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-navy">
              Akses Cepat Localhost
            </span>
            <span className="rounded-md border border-status-warn/30 bg-status-warn-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-status-warn">
              Localhost
            </span>
          </div>
          <div className="mt-2.5 grid gap-2">
            {LOCALHOST_ROLE_OPTIONS.map((option) => {
              const isAutoLoggingThis = activeAutoLogin === option.profile;
              const buttonStyle = option.isDeniedTest
                ? "border-status-sos/40 bg-surface text-status-sos hover:border-status-sos hover:bg-status-sos-soft"
                : "border-navy/25 bg-surface text-navy hover:border-navy hover:bg-primary-soft";

              return (
                <button
                  key={option.profile}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleLocalhostAutoLogin(option)}
                  aria-label={`Auto login sebagai ${option.shortLabel}`}
                  className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition disabled:opacity-60 ${buttonStyle}`}
                >
                  <span className="flex items-center gap-2">
                    {option.isDeniedTest ? (
                      <SosBeaconIcon className="h-4 w-4 shrink-0" />
                    ) : (
                      <ShieldCheckIcon className="h-4 w-4 shrink-0" />
                    )}
                    <span>{option.label}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] font-bold">
                    {isAutoLoggingThis ? "Masuk..." : "Auto Login"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {!isLiveBackend ? (
        <div className="cuak-inset mt-5 px-3.5 py-3 text-xs text-ink">
          <p className="font-semibold text-navy">Akun Operator Prototipe</p>
          <p className="mt-1 font-mono text-muted">
            operator.lumajang@cuak.id / operator.sleman@cuak.id
          </p>
          <p className="mt-1 text-muted">
            Gunakan kata sandi minimal 6 karakter sesuai akun yang terdaftar.
          </p>
        </div>
      ) : null}
    </div>
  );
}
