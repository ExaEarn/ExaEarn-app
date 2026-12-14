import type { ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import * as Crypto from "expo-crypto";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AnimatedPressable } from "../components/AnimatedPressable";
import { useAuth } from "../context/AuthContext";
import { fonts } from "../theme/colors";

type Props = { fontsReady: boolean; onBack: () => void };
type RecordValue = Record<string, unknown>;
type FormValues = {
  country: string;
  currency: string;
  source_account: string;
  amount: string;
  bank_code: string;
  bank_name: string;
  account_number: string;
  account_name: string;
  narration: string;
  beneficiary_id: string;
  save_beneficiary: boolean;
  is_default_beneficiary: boolean;
};
type Bank = { code: string; name: string };
type Beneficiary = {
  id: string;
  country: string;
  currency: string;
  bank_code: string;
  bank_name: string;
  account_number: string;
  masked_account_number: string;
  account_name: string;
  provider: string;
  is_default: boolean;
};

const initialForm: FormValues = {
  country: "NG",
  currency: "NGN",
  source_account: "funding",
  amount: "",
  bank_code: "",
  bank_name: "",
  account_number: "",
  account_name: "",
  narration: "ExaEarn Withdrawal",
  beneficiary_id: "",
  save_beneficiary: false,
  is_default_beneficiary: false,
};

function asRecord(value: unknown): RecordValue | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : null;
}

function unwrap(value: unknown): RecordValue {
  const record = asRecord(value);
  return asRecord(record?.data) || record || {};
}

function text(value: unknown, fallback = "") {
  return value === null || value === undefined ? fallback : String(value);
}

function amountValue(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatMoney(value: unknown, currency: string) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return `-- ${currency}`;
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(parsed);
  } catch {
    return `${parsed.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${currency}`;
  }
}

function normalizeBanks(payload: unknown): Bank[] {
  const rows = unwrap(payload).items;
  return Array.isArray(rows) ? rows.map(asRecord).filter((row): row is RecordValue => row !== null).map((row) => ({
    code: text(row.code),
    name: text(row.name, text(row.label, text(row.code))),
  })).filter((row) => row.code) : [];
}

function normalizeBeneficiaries(payload: unknown): Beneficiary[] {
  const rows = unwrap(payload).items;
  return Array.isArray(rows) ? rows.map(asRecord).filter((row): row is RecordValue => row !== null).map((row) => ({
    id: text(row.id),
    country: text(row.country, "NG"),
    currency: text(row.currency, "NGN"),
    bank_code: text(row.bank_code),
    bank_name: text(row.bank_name, text(row.bank)),
    account_number: text(row.account_number),
    masked_account_number: text(row.masked_account_number),
    account_name: text(row.account_name),
    provider: text(row.provider),
    is_default: row.is_default === true,
  })).filter((row) => row.id) : [];
}

function DetailLine({ label, value }: { label: string; value: string }) {
  return <View style={styles.detailLine}><Text style={styles.mutedText}>{label}</Text><Text style={styles.detailValue}>{value || "--"}</Text></View>;
}

function Banner({ text: value, tone = "error" }: { text: string; tone?: "error" | "success" }) {
  return <View style={[styles.banner, tone === "success" ? styles.bannerSuccess : styles.bannerError]} accessibilityRole="alert"><Text style={styles.bannerText}>{value}</Text></View>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text>{children}</View>;
}

export default function FiatWithdrawalScreen({ fontsReady, onBack }: Props) {
  const insets = useSafeAreaInsets();
  const { request } = useAuth();
  const [form, setForm] = useState<FormValues>(initialForm);
  const [meta, setMeta] = useState<RecordValue | null>(null);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [history, setHistory] = useState<RecordValue[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [hiddenBalance, setHiddenBalance] = useState(false);
  const [screen, setScreen] = useState<"form" | "review" | "verification" | "submitted">("form");
  const [bankSearch, setBankSearch] = useState("");
  const [bankSheetVisible, setBankSheetVisible] = useState(false);
  const [resolvedAccount, setResolvedAccount] = useState<RecordValue | null>(null);
  const [resolvingAccount, setResolvingAccount] = useState(false);
  const [resolveError, setResolveError] = useState("");
  const [quote, setQuote] = useState<RecordValue | null>(null);
  const [quoteFor, setQuoteFor] = useState("");
  const [quoteError, setQuoteError] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [intent, setIntent] = useState<RecordValue | null>(null);
  const [challenge, setChallenge] = useState<RecordValue | null>(null);
  const [verificationMethods, setVerificationMethods] = useState<RecordValue[]>([]);
  const [verificationMethod, setVerificationMethod] = useState("email");
  const [verificationCode, setVerificationCode] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setLoadErrors([]);
    const errors: string[] = [];
    try {
      const metaResult = await request<unknown>(`/api/fiat-withdrawals/meta?currency=${encodeURIComponent(form.currency)}`, { method: "GET", timeoutMs: 20000 });
      const nextMeta = unwrap(metaResult);
      setMeta(nextMeta);
      const methods = Array.isArray(nextMeta.verification_methods) ? nextMeta.verification_methods.map(asRecord).filter((row): row is RecordValue => row !== null && row.enabled !== false) : [];
      setVerificationMethods(methods);
      if (methods.length && !methods.some((method) => text(method.key) === verificationMethod)) setVerificationMethod(text(methods[0].key, "email"));
    } catch (loadError) {
      errors.push(loadError instanceof Error ? loadError.message : "Unable to load fiat withdrawal information.");
    }

    const parallel = await Promise.allSettled([
      request<unknown>(`/api/fiat-withdrawals/banks?country=${encodeURIComponent(form.country)}&currency=${encodeURIComponent(form.currency)}`, { method: "GET", timeoutMs: 10000 }),
      request<unknown>(`/api/fiat-withdrawals/beneficiaries?currency=${encodeURIComponent(form.currency)}`, { method: "GET", timeoutMs: 10000 }),
      request<unknown>("/api/fiat-withdrawals/history", { method: "GET", timeoutMs: 10000 }),
    ]);
    if (parallel[0].status === "fulfilled") setBanks(normalizeBanks(parallel[0].value));
    else errors.push(parallel[0].reason instanceof Error ? parallel[0].reason.message : "Unable to load supported banks.");
    if (parallel[1].status === "fulfilled") setBeneficiaries(normalizeBeneficiaries(parallel[1].value));
    else errors.push(parallel[1].reason instanceof Error ? parallel[1].reason.message : "Unable to load saved beneficiaries.");
    if (parallel[2].status === "fulfilled") {
      const rows = unwrap(parallel[2].value).items;
      setHistory(Array.isArray(rows) ? rows.map(asRecord).filter((row): row is RecordValue => row !== null) : []);
    } else errors.push(parallel[2].reason instanceof Error ? parallel[2].reason.message : "Unable to load withdrawal history.");
    setLoadErrors(errors);
    setLoading(false);
    setRefreshing(false);
  }, [form.country, form.currency, request, verificationMethod]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const updateForm = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setError("");
    setSuccess("");
  };

  useEffect(() => {
    if (form.beneficiary_id || !form.bank_code || form.account_number.replace(/\D/g, "").length < 6) {
      setResolvedAccount(null);
      setResolveError("");
      setResolvingAccount(false);
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      setResolvingAccount(true);
      setResolveError("");
      try {
        const result = unwrap(await request<unknown>("/api/fiat-withdrawals/resolve-account", {
          method: "POST",
          body: JSON.stringify({
            country: form.country,
            currency: form.currency,
            bank_code: form.bank_code,
            account_number: form.account_number,
          }),
        }));
        if (active) {
          if (!result.account_name) throw new Error("Bank account verification did not return an account name.");
          setResolvedAccount(result);
          setForm((current) => ({ ...current, account_name: text(result.account_name) }));
        }
      } catch (resolveIssue) {
        if (active) {
          setResolvedAccount(null);
          setResolveError(resolveIssue instanceof Error ? resolveIssue.message : "Unable to verify this bank account.");
        }
      } finally {
        if (active) setResolvingAccount(false);
      }
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [form.account_number, form.bank_code, form.beneficiary_id, form.country, form.currency, request]);

  useEffect(() => {
    if (!form.amount || amountValue(form.amount) <= 0) {
      setQuote(null);
      setQuoteFor("");
      setQuoteError("");
      setQuoting(false);
      return;
    }
    let active = true;
    const requestKey = `${form.currency}:${form.source_account}:${form.amount}`;
    setQuote(null);
    setQuoteFor("");
    setQuoting(true);
    setQuoteError("");
    const timer = setTimeout(async () => {
      try {
        const nextQuote = unwrap(await request<unknown>("/api/fiat-withdrawals/quote", {
          method: "POST",
          body: JSON.stringify({ currency: form.currency, amount: form.amount, source_account: form.source_account }),
        }));
        if (active) {
          setQuote(nextQuote);
          setQuoteFor(requestKey);
        }
      } catch (quoteIssue) {
        if (active) {
          setQuote(null);
          setQuoteError(quoteIssue instanceof Error ? quoteIssue.message : "Unable to quote this fiat withdrawal.");
        }
      } finally {
        if (active) setQuoting(false);
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [form.amount, form.currency, form.source_account, request]);

  const balance = asRecord(meta?.balance);
  const hasCurrentBalance = text(balance?.currency).toUpperCase() === form.currency.toUpperCase();
  const availableBalance = hasCurrentBalance ? text(balance?.available, "0") : "0";
  const currentQuoteKey = `${form.currency}:${form.source_account}:${form.amount}`;
  const currencyList: string[] = Array.isArray(meta?.supported_currencies) ? meta.supported_currencies.map(String) : ["NGN", "USD"];
  const countries: RecordValue[] = Array.isArray(meta?.countries) ? meta.countries.map(asRecord).filter((row): row is RecordValue => row !== null) : [
    { code: "NG", name: "Nigeria", default_currency: "NGN" },
    { code: "US", name: "United States", default_currency: "USD" },
  ];
  const filteredBanks = useMemo(() => {
    const needle = bankSearch.trim().toLowerCase();
    return banks.filter((bank) => !needle || bank.name.toLowerCase().includes(needle) || bank.code.toLowerCase().includes(needle));
  }, [bankSearch, banks]);
  const selectedBeneficiary = beneficiaries.find((beneficiary) => beneficiary.id === form.beneficiary_id) || null;
  const accountVerified = Boolean(selectedBeneficiary || (resolvedAccount?.verified === true && resolvedAccount?.account_name));
  const canReview = Boolean(
    form.country.length === 2
    && form.currency
    && hasCurrentBalance
    && amountValue(form.amount) > 0
    && quote
    && quoteFor === currentQuoteKey
    && !quoting
    && !quoteError
    && form.bank_code
    && form.bank_name
    && form.account_name.trim()
    && form.account_number.replace(/\D/g, "").length >= 6
    && accountVerified
    && amountValue(form.amount) <= amountValue(availableBalance),
  );

  const chooseBeneficiary = (beneficiary: Beneficiary) => {
    setForm((current) => ({
      ...current,
      country: beneficiary.country,
      currency: beneficiary.currency,
      beneficiary_id: beneficiary.id,
      bank_code: beneficiary.bank_code || "__saved__",
      bank_name: beneficiary.bank_name,
      account_number: beneficiary.account_number,
      account_name: beneficiary.account_name,
    }));
    setResolvedAccount(null);
    setResolveError("");
    setError("");
  };

  const chooseBank = (bank: Bank) => {
    setForm((current) => ({
      ...current,
      beneficiary_id: "",
      bank_code: bank.code,
      bank_name: bank.name,
      account_number: "",
      account_name: "",
      save_beneficiary: false,
      is_default_beneficiary: false,
    }));
    setResolvedAccount(null);
    setResolveError("");
    setBankSheetVisible(false);
    setBankSearch("");
  };

  const chooseNewRecipient = () => {
    setForm((current) => ({
      ...current,
      beneficiary_id: "",
      bank_code: "",
      bank_name: "",
      account_number: "",
      account_name: "",
      save_beneficiary: false,
      is_default_beneficiary: false,
    }));
    setResolvedAccount(null);
    setResolveError("");
  };

  const useMaxAmount = () => {
    if (hasCurrentBalance) updateForm("amount", availableBalance);
  };

  const createIntent = async () => {
    setSubmitting(true);
    setError("");
    try {
      const payload = {
        source_account: form.source_account,
        country: form.country,
        currency: form.currency,
        amount: form.amount,
        beneficiary_id: form.beneficiary_id || undefined,
        bank_code: form.beneficiary_id ? undefined : form.bank_code,
        bank_name: form.beneficiary_id ? undefined : form.bank_name,
        account_number: form.beneficiary_id ? undefined : form.account_number,
        account_name: form.beneficiary_id ? undefined : form.account_name,
        provider: form.beneficiary_id ? undefined : text(resolvedAccount?.provider),
        narration: form.narration.trim() || "ExaEarn Withdrawal",
        save_beneficiary: !form.beneficiary_id && form.save_beneficiary,
        is_default_beneficiary: !form.beneficiary_id && form.is_default_beneficiary,
      };
      const response = unwrap(await request<unknown>("/api/fiat-withdrawals/intents", {
        method: "POST",
        headers: { "Idempotency-Key": Crypto.randomUUID() },
        body: JSON.stringify(payload),
      }));
      const created = asRecord(response.intent) || response;
      if (!created.uuid) throw new Error("The withdrawal request did not return an intent reference.");
      setIntent(created);
      setScreen("review");
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Unable to prepare withdrawal review.");
    } finally {
      setSubmitting(false);
    }
  };

  const startChallenge = async (method = verificationMethod) => {
    if (!intent?.uuid) return;
    setSubmitting(true);
    setError("");
    try {
      const response = unwrap(await request<unknown>(`/api/fiat-withdrawals/intents/${encodeURIComponent(text(intent.uuid))}/verification-challenges`, {
        method: "POST",
        body: JSON.stringify({ method }),
      }));
      setChallenge(asRecord(response.challenge) || response);
      setVerificationMethod(method);
      setVerificationCode("");
      setScreen("verification");
    } catch (challengeError) {
      setError(challengeError instanceof Error ? challengeError.message : "Unable to start withdrawal verification.");
    } finally {
      setSubmitting(false);
    }
  };

  const verifyAndSubmit = async () => {
    if (!intent?.uuid || verificationCode.length !== 6) return;
    setSubmitting(true);
    setError("");
    try {
      const response = unwrap(await request<unknown>(`/api/fiat-withdrawals/intents/${encodeURIComponent(text(intent.uuid))}/verify`, {
        method: "POST",
        body: JSON.stringify({ method: verificationMethod, code: verificationCode }),
      }));
      const updatedIntent = asRecord(response.intent) || response;
      setIntent(updatedIntent);
      setScreen("submitted");
      setSuccess("Withdrawal submitted for processing.");
      await loadData(true);
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : "Unable to verify withdrawal.");
    } finally {
      setSubmitting(false);
    }
  };

  const backAction = () => {
    if (screen === "form") onBack();
    else if (screen === "review") { setScreen("form"); setError(""); }
    else if (screen === "verification") { setScreen("review"); setError(""); }
    else onBack();
  };

  if (loading && !meta) {
    return <View style={[styles.fill, styles.centered]}><ActivityIndicator color="#f4d37d" /><Text style={styles.mutedText}>Loading fiat withdrawal options…</Text></View>;
  }

  return (
    <View style={styles.fill}>
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <AnimatedPressable onPress={backAction} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={20} color="#eef2f6" />
        </AnimatedPressable>
        <Text style={[styles.title, !fontsReady ? styles.systemFont : null]} accessibilityRole="header">
          {screen === "form" ? "Fiat Withdrawal" : screen === "review" ? "Review Withdrawal" : screen === "verification" ? "Verify Withdrawal" : "Withdrawal Status"}
        </Text>
        <AnimatedPressable onPress={() => void loadData(true)} disabled={refreshing} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Refresh fiat withdrawal">
          {refreshing ? <ActivityIndicator size="small" color="#c6ced8" /> : <Ionicons name="refresh-outline" size={19} color="#c6ced8" />}
        </AnimatedPressable>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(34, insets.bottom + 28) }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadData(true)} tintColor="#f4d37d" />}
      >
        {loadErrors.map((message, index) => <Banner key={`${index}-${message}`} text={message} />)}
        {error ? <Banner text={error} /> : null}
        {success ? <Banner text={success} tone="success" /> : null}

        {screen === "form" ? (
          <>
            <View style={styles.balanceCard}>
              <View style={styles.balanceHeader}>
                <View style={styles.balanceCopy}>
                  <Text style={styles.eyebrow}>Available balance · Funding Wallet</Text>
                  <Text style={styles.balanceValue}>{hiddenBalance ? "••••••••" : formatMoney(availableBalance, form.currency)}</Text>
                  <Text style={styles.bodyText}>Pending: {hiddenBalance ? "••••" : hasCurrentBalance ? formatMoney(balance?.pending_withdrawals, form.currency) : "Loading balance…"}</Text>
                </View>
                <AnimatedPressable onPress={() => setHiddenBalance((value) => !value)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel={hiddenBalance ? "Show balance" : "Hide balance"}>
                  <Ionicons name={hiddenBalance ? "eye-outline" : "eye-off-outline"} size={19} color="#e2c36e" />
                </AnimatedPressable>
              </View>
              <DetailLine label="Daily limit" value={hiddenBalance ? "••••" : hasCurrentBalance ? formatMoney(balance?.daily_limit, form.currency) : "Loading…"} />
              <DetailLine label="Remaining today" value={hiddenBalance ? "••••" : hasCurrentBalance ? formatMoney(balance?.remaining_daily_limit, form.currency) : "Loading…"} />
            </View>

            <View style={styles.panel}>
              <Text style={styles.eyebrow}>Destination</Text>
              <Text style={styles.sectionTitle}>Bank account details</Text>
              <View style={styles.choiceRow}>
                <AnimatedPressable onPress={chooseNewRecipient} style={[styles.choiceChip, !form.beneficiary_id ? styles.choiceSelected : null]} accessibilityRole="button" accessibilityState={{ selected: !form.beneficiary_id }}>
                  <Text style={[styles.choiceText, !form.beneficiary_id ? styles.choiceTextSelected : null]}>New recipient</Text>
                </AnimatedPressable>
                {beneficiaries.map((beneficiary) => (
                  <AnimatedPressable key={beneficiary.id} onPress={() => chooseBeneficiary(beneficiary)} style={[styles.choiceChip, form.beneficiary_id === beneficiary.id ? styles.choiceSelected : null]} accessibilityRole="button" accessibilityState={{ selected: form.beneficiary_id === beneficiary.id }}>
                    <Text style={[styles.choiceText, form.beneficiary_id === beneficiary.id ? styles.choiceTextSelected : null]} numberOfLines={1}>{beneficiary.bank_name}</Text>
                  </AnimatedPressable>
                ))}
              </View>
              {form.beneficiary_id && selectedBeneficiary ? (
                <View style={styles.recipientCard}>
                  <Text style={styles.recipientName}>{selectedBeneficiary.account_name}</Text>
                  <Text style={styles.mutedText}>{selectedBeneficiary.bank_name} · {selectedBeneficiary.masked_account_number || selectedBeneficiary.account_number}</Text>
                </View>
              ) : (
                <>
                  <Field label="Country">
                    <View style={styles.choiceRow}>
                      {countries.map((country) => {
                        const code = text(country.code);
                        return <AnimatedPressable key={code} onPress={() => {
                          updateForm("country", code);
                          updateForm("bank_code", "");
                          updateForm("bank_name", "");
                          updateForm("account_number", "");
                          updateForm("account_name", "");
                          setResolvedAccount(null);
                        }} style={[styles.choiceChip, form.country === code ? styles.choiceSelected : null]} accessibilityRole="button"><Text style={[styles.choiceText, form.country === code ? styles.choiceTextSelected : null]}>{text(country.name, code)}</Text></AnimatedPressable>;
                      })}
                    </View>
                  </Field>
                  <Field label="Currency">
                    <View style={styles.choiceRow}>
                      {currencyList.map((currency) => <AnimatedPressable key={currency} onPress={() => {
                        updateForm("currency", currency);
                        const country = countries.find((item) => text(item.default_currency).toUpperCase() === currency.toUpperCase());
                        if (country) updateForm("country", text(country.code, form.country));
                        updateForm("bank_code", "");
                        updateForm("bank_name", "");
                        updateForm("account_number", "");
                        updateForm("account_name", "");
                        setResolvedAccount(null);
                      }} style={[styles.choiceChip, form.currency.toUpperCase() === currency.toUpperCase() ? styles.choiceSelected : null]} accessibilityRole="button"><Text style={[styles.choiceText, form.currency.toUpperCase() === currency.toUpperCase() ? styles.choiceTextSelected : null]}>{currency}</Text></AnimatedPressable>)}
                    </View>
                  </Field>
                  <Field label="Bank">
                    <AnimatedPressable onPress={() => setBankSheetVisible(true)} style={styles.selectInput} accessibilityRole="button">
                      <Text style={[styles.selectText, !form.bank_name ? styles.placeholder : null]}>{form.bank_name || (banks.length ? "Choose a bank" : "No banks available for this country and currency")}</Text>
                      <Ionicons name="chevron-down" size={17} color="#a8b3bf" />
                    </AnimatedPressable>
                  </Field>
                  <Field label="Account number">
                    <TextInput value={form.account_number} onChangeText={(value) => {
                      updateForm("account_number", value.replace(/\D/g, "").slice(0, 32));
                      setResolvedAccount(null);
                      setForm((current) => ({ ...current, account_name: "" }));
                    }} editable={Boolean(form.bank_code)} placeholder="Enter bank account number" placeholderTextColor="#718091" keyboardType="number-pad" style={styles.input} />
                    {resolvingAccount ? <Text style={styles.fieldHint}>Verifying bank account…</Text> : null}
                    {resolveError ? <Text style={styles.inlineError}>{resolveError}</Text> : null}
                    {resolvedAccount?.verified === true ? <Text style={styles.verifiedText}>Verified account name: {text(resolvedAccount.account_name)}</Text> : null}
                  </Field>
                  <AnimatedPressable onPress={() => updateForm("save_beneficiary", !form.save_beneficiary)} style={styles.checkRow} accessibilityRole="checkbox" accessibilityState={{ checked: form.save_beneficiary }}>
                    <View style={[styles.checkbox, form.save_beneficiary ? styles.checkboxOn : null]}>{form.save_beneficiary ? <Ionicons name="checkmark" size={12} color="#151108" /> : null}</View>
                    <Text style={styles.mutedText}>Save this account as a beneficiary</Text>
                  </AnimatedPressable>
                  {form.save_beneficiary ? <AnimatedPressable onPress={() => updateForm("is_default_beneficiary", !form.is_default_beneficiary)} style={styles.checkRow} accessibilityRole="checkbox" accessibilityState={{ checked: form.is_default_beneficiary }}><View style={[styles.checkbox, form.is_default_beneficiary ? styles.checkboxOn : null]}>{form.is_default_beneficiary ? <Ionicons name="checkmark" size={12} color="#151108" /> : null}</View><Text style={styles.mutedText}>Set as default beneficiary</Text></AnimatedPressable> : null}
                </>
              )}
            </View>

            <View style={styles.panel}>
              <Text style={styles.eyebrow}>Withdrawal amount</Text>
              <Text style={styles.sectionTitle}>Review the payout quote</Text>
              <Field label={`Amount (${form.currency})`}>
                <View style={styles.amountRow}>
                  <TextInput value={form.amount} onChangeText={(value) => updateForm("amount", value.replace(/[^\d.]/g, ""))} placeholder="0.00" placeholderTextColor="#718091" keyboardType="decimal-pad" style={styles.amountInput} />
                  <AnimatedPressable onPress={useMaxAmount} style={styles.maxButton} accessibilityRole="button"><Text style={styles.maxText}>MAX</Text></AnimatedPressable>
                </View>
                <Text style={styles.fieldHint}>Available: {hiddenBalance ? "••••" : hasCurrentBalance ? formatMoney(availableBalance, form.currency) : "Loading balance…"}</Text>
              </Field>
              <DetailLine label="Fee" value={quoting || quoteFor !== currentQuoteKey ? "Calculating…" : formatMoney(quote?.fee, form.currency)} />
              <DetailLine label="Recipient receives" value={quoting || quoteFor !== currentQuoteKey ? "Calculating…" : formatMoney(quote?.recipient_receives, form.currency)} />
              <DetailLine label="Estimated arrival" value={text(quote?.estimated_arrival, "--")} />
              <DetailLine label="Minimum" value={formatMoney(quote?.minimum ?? asRecord(meta?.limits)?.minimum, form.currency)} />
              <DetailLine label="Maximum" value={formatMoney(quote?.maximum ?? asRecord(meta?.limits)?.maximum, form.currency)} />
              <DetailLine label="Daily remaining limit" value={formatMoney(quote?.daily_remaining_limit ?? asRecord(meta?.limits)?.remaining_daily, form.currency)} />
              {quoteError ? <Text style={styles.inlineError}>{quoteError}</Text> : null}
              <Field label="Narration">
                <TextInput value={form.narration} onChangeText={(value) => updateForm("narration", value.slice(0, 255))} placeholder="Add a transfer description" placeholderTextColor="#718091" style={styles.input} />
              </Field>
            </View>

            <View style={styles.panel}>
              <Text style={styles.eyebrow}>Withdrawal summary</Text>
              <DetailLine label="Source account" value="Funding Wallet" />
              <DetailLine label="Recipient" value={form.account_name || "--"} />
              <DetailLine label="Bank" value={form.bank_name || "--"} />
              <DetailLine label="Account number" value={form.account_number ? `••••${form.account_number.slice(-4)}` : "--"} />
              <DetailLine label="Amount" value={formatMoney(quote?.amount ?? form.amount, form.currency)} />
              <DetailLine label="Fee" value={formatMoney(quote?.fee, form.currency)} />
              <DetailLine label="Recipient receives" value={formatMoney(quote?.recipient_receives, form.currency)} />
              <AnimatedPressable onPress={() => void createIntent()} disabled={!canReview || submitting} style={[styles.primaryButton, (!canReview || submitting) ? styles.disabled : null]} accessibilityRole="button">
                {submitting ? <ActivityIndicator color="#1d1608" /> : <Text style={styles.primaryButtonText}>Review withdrawal</Text>}
              </AnimatedPressable>
            </View>

            <View style={styles.panel}>
              <Text style={styles.eyebrow}>Fiat withdrawal history</Text>
              {history.length ? history.slice(0, 8).map((item, index) => (
                <View key={text(item.reference, String(index))} style={styles.historyCard}>
                  <DetailLine label={text(item.reference, "Withdrawal")} value={text(item.status, "processing").replace(/_/g, " ")} />
                  <Text style={styles.historyAmount}>{formatMoney(item.amount, text(item.currency, form.currency))}</Text>
                  <Text style={styles.mutedText}>{text(item.bank, text(item.bank_name, "Bank payout"))} · {text(item.masked_account_number, "--")}</Text>
                </View>
              )) : <Text style={styles.mutedText}>No fiat withdrawal history yet.</Text>}
            </View>
          </>
        ) : null}

        {screen === "review" && intent ? (
          <View style={styles.panel}>
            <Text style={styles.eyebrow}>Final review</Text>
            <Text style={styles.heading}>Confirm bank withdrawal</Text>
            <DetailLine label="Recipient" value={text(intent.account_name)} />
            <DetailLine label="Bank" value={text(intent.bank_name)} />
            <DetailLine label="Account number" value={text(asRecord(intent.metadata)?.masked_account_number, `••••${form.account_number.slice(-4)}`)} />
            <DetailLine label="Amount" value={formatMoney(intent.amount, text(intent.currency, form.currency))} />
            <DetailLine label="Fee" value={formatMoney(intent.fee, text(intent.currency, form.currency))} />
            <DetailLine label="Narration" value={text(intent.narration)} />
            <DetailLine label="Estimated arrival" value={text(intent.estimated_arrival, "--")} />
            <DetailLine label="Remaining balance" value={formatMoney(intent.remaining_balance_after, text(intent.currency, form.currency))} />
            <View style={styles.warningBox}><Text style={styles.warningTitle}>Please check carefully</Text><Text style={styles.warningText}>Bank transfers may not be reversible after processing. Verification is required before funds are reserved and the payout is submitted.</Text></View>
            <View style={styles.buttonRow}>
              <AnimatedPressable onPress={() => { setScreen("form"); setError(""); }} style={styles.secondaryButton} accessibilityRole="button"><Text style={styles.secondaryButtonText}>Edit details</Text></AnimatedPressable>
              <AnimatedPressable onPress={() => void startChallenge()} disabled={submitting} style={[styles.primaryButton, submitting ? styles.disabled : null]} accessibilityRole="button">
                {submitting ? <ActivityIndicator color="#1d1608" /> : <Text style={styles.primaryButtonText}>Confirm & verify</Text>}
              </AnimatedPressable>
            </View>
          </View>
        ) : null}

        {screen === "verification" ? (
          <View style={styles.panel}>
            <Text style={styles.eyebrow}>Secure verification</Text>
            <Text style={styles.heading}>Verify this withdrawal</Text>
            <Text style={styles.bodyText}>A verification challenge is required before the bank payout can be submitted. Choose an enabled method and enter its 6-digit code.</Text>
            {verificationMethods.map((method) => {
              const key = text(method.key);
              return <AnimatedPressable key={key} onPress={() => { if (key !== verificationMethod) void startChallenge(key); }} style={[styles.methodCard, verificationMethod === key ? styles.methodSelected : null]} accessibilityRole="button" accessibilityState={{ selected: verificationMethod === key }}>
                <View style={styles.methodCopy}><Text style={styles.methodTitle}>{text(method.label, key)}</Text><Text style={styles.mutedText}>{verificationMethod === key ? "Selected verification method" : "Tap to send a new challenge"}</Text></View>
                {verificationMethod === key ? <Ionicons name="checkmark-circle" size={19} color="#e2c36e" /> : null}
              </AnimatedPressable>;
            })}
            <Field label="6-digit verification code">
              <TextInput value={verificationCode} onChangeText={(value) => setVerificationCode(value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" placeholderTextColor="#718091" keyboardType="number-pad" style={styles.input} maxLength={6} />
            </Field>
            {challenge?.development_code ? <Banner text={`Development verification code: ${text(challenge.development_code)}`} tone="success" /> : null}
            <Text style={styles.fieldHint}>Code expires at {challenge?.expires_at ? new Date(text(challenge.expires_at)).toLocaleTimeString() : "--"}.</Text>
            <View style={styles.buttonRow}>
              <AnimatedPressable onPress={() => setScreen("review")} style={styles.secondaryButton} accessibilityRole="button"><Text style={styles.secondaryButtonText}>Back</Text></AnimatedPressable>
              <AnimatedPressable onPress={() => void verifyAndSubmit()} disabled={submitting || verificationCode.length !== 6} style={[styles.primaryButton, (submitting || verificationCode.length !== 6) ? styles.disabled : null]} accessibilityRole="button">
                {submitting ? <ActivityIndicator color="#1d1608" /> : <Text style={styles.primaryButtonText}>Verify & submit</Text>}
              </AnimatedPressable>
            </View>
          </View>
        ) : null}

        {screen === "submitted" && intent ? (
          <View style={styles.panel}>
            <View style={styles.successIcon}><Ionicons name="checkmark" size={27} color="#06140e" /></View>
            <Text style={styles.heading}>Withdrawal submitted</Text>
            <Text style={styles.bodyText}>The payout was verified and submitted. It is not necessarily settled yet; follow its status in your withdrawal history.</Text>
            <DetailLine label="Reference" value={text(intent.reference)} />
            <DetailLine label="Status" value={text(intent.status, "processing").replace(/_/g, " ")} />
            <DetailLine label="Recipient" value={text(intent.account_name)} />
            <DetailLine label="Bank" value={text(intent.bank_name)} />
            <DetailLine label="Amount" value={formatMoney(intent.amount, text(intent.currency, form.currency))} />
            <DetailLine label="Fee" value={formatMoney(intent.fee, text(intent.currency, form.currency))} />
            <AnimatedPressable onPress={onBack} style={styles.primaryButton} accessibilityRole="button"><Text style={styles.primaryButtonText}>Back to withdrawal center</Text></AnimatedPressable>
          </View>
        ) : null}
      </ScrollView>

      <Modal visible={bankSheetVisible} transparent animationType="slide" onRequestClose={() => setBankSheetVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.bankSheet, { paddingBottom: Math.max(16, insets.bottom + 10) }]}>
            <View style={styles.sheetHeader}>
              <Text style={styles.confirmTitle}>Choose a bank</Text>
              <AnimatedPressable onPress={() => setBankSheetVisible(false)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Close bank list"><Ionicons name="close" size={20} color="#e8edf2" /></AnimatedPressable>
            </View>
            <View style={styles.searchBox}><Ionicons name="search-outline" size={17} color="#7f8b9b" /><TextInput value={bankSearch} onChangeText={setBankSearch} placeholder="Search bank" placeholderTextColor="#718091" style={styles.searchInput} /></View>
            <ScrollView keyboardShouldPersistTaps="handled">
              {filteredBanks.map((bank) => <AnimatedPressable key={bank.code} onPress={() => chooseBank(bank)} style={styles.bankRow} accessibilityRole="button"><Text style={styles.bankName}>{bank.name}</Text><Ionicons name="chevron-forward" size={15} color="#798596" /></AnimatedPressable>)}
              {!filteredBanks.length ? <Text style={styles.mutedText}>No matching banks are available.</Text> : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: "#05070c" },
  centered: { alignItems: "center", justifyContent: "center", gap: 12 },
  header: { minHeight: 62, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 15, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.07)", backgroundColor: "#080b12" },
  title: { flex: 1, color: "#f5f7fa", fontFamily: fonts.display, fontSize: 17, textAlign: "center" },
  systemFont: { fontFamily: fonts.semibold },
  iconButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 12 },
  content: { width: "100%", maxWidth: 900, alignSelf: "center", gap: 13, paddingHorizontal: 14, paddingTop: 14 },
  panel: { gap: 11, padding: 15, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", borderRadius: 20, backgroundColor: "#0b0f18" },
  balanceCard: { gap: 11, padding: 16, borderWidth: 1, borderColor: "rgba(209,171,85,0.28)", borderRadius: 20, backgroundColor: "#151109" },
  balanceHeader: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  balanceCopy: { flex: 1, gap: 7 },
  balanceValue: { color: "#fff", fontFamily: fonts.display, fontSize: 23 },
  eyebrow: { color: "#a89b77", fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 1.4, textTransform: "uppercase" },
  heading: { color: "#f7f8fa", fontFamily: fonts.display, fontSize: 19 },
  sectionTitle: { color: "#f1f3f5", fontFamily: fonts.semibold, fontSize: 14 },
  bodyText: { color: "#98a5b4", fontFamily: fonts.body, fontSize: 10, lineHeight: 16 },
  mutedText: { color: "#9ba8b7", fontFamily: fonts.body, fontSize: 9 },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choiceChip: { maxWidth: "100%", minHeight: 34, justifyContent: "center", paddingHorizontal: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", borderRadius: 10, backgroundColor: "#080c13" },
  choiceSelected: { borderColor: "rgba(209,171,85,0.55)", backgroundColor: "rgba(209,171,85,0.12)" },
  choiceText: { color: "#a8b3bf", fontFamily: fonts.medium, fontSize: 9 },
  choiceTextSelected: { color: "#f4d37d" },
  field: { gap: 6, marginTop: 3 },
  label: { color: "#8995a5", fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 0.8, textTransform: "uppercase" },
  input: { minHeight: 45, paddingHorizontal: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 12, backgroundColor: "#060910", color: "#f4f6f8", fontFamily: fonts.body, fontSize: 11 },
  selectInput: { minHeight: 45, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 9, paddingHorizontal: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 12, backgroundColor: "#060910" },
  selectText: { flex: 1, color: "#f4f6f8", fontFamily: fonts.body, fontSize: 10 },
  placeholder: { color: "#718091" },
  fieldHint: { color: "#778493", fontFamily: fonts.body, fontSize: 9 },
  inlineError: { color: "#ff9ba2", fontFamily: fonts.body, fontSize: 9 },
  verifiedText: { color: "#86dfb5", fontFamily: fonts.medium, fontSize: 9 },
  checkRow: { minHeight: 32, flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start" },
  checkbox: { width: 16, height: 16, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#667384", borderRadius: 4 },
  checkboxOn: { borderColor: "#f4d37d", backgroundColor: "#f4d37d" },
  recipientCard: { gap: 5, padding: 11, borderWidth: 1, borderColor: "rgba(75,211,154,0.25)", borderRadius: 12, backgroundColor: "rgba(75,211,154,0.08)" },
  recipientName: { color: "#eff7f3", fontFamily: fonts.medium, fontSize: 11 },
  amountRow: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 12, backgroundColor: "#060910" },
  amountInput: { flex: 1, minWidth: 0, color: "#f4f6f8", fontFamily: fonts.medium, fontSize: 12 },
  maxButton: { minHeight: 29, justifyContent: "center", paddingHorizontal: 9, borderWidth: 1, borderColor: "rgba(209,171,85,0.4)", borderRadius: 16, backgroundColor: "rgba(209,171,85,0.1)" },
  maxText: { color: "#f4d37d", fontFamily: fonts.semibold, fontSize: 9 },
  detailLine: { minHeight: 29, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.05)" },
  detailValue: { flexShrink: 1, color: "#f1f3f5", fontFamily: fonts.medium, fontSize: 10, textAlign: "right" },
  primaryButton: { minHeight: 46, flex: 1, alignItems: "center", justifyContent: "center", marginTop: 5, paddingHorizontal: 12, borderRadius: 13, backgroundColor: "#d1ab55" },
  primaryButtonText: { color: "#1d1608", fontFamily: fonts.semibold, fontSize: 10 },
  secondaryButton: { minHeight: 46, flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", borderRadius: 12, backgroundColor: "#111722" },
  secondaryButtonText: { color: "#e4e9ee", fontFamily: fonts.semibold, fontSize: 10 },
  disabled: { opacity: 0.45 },
  banner: { padding: 11, borderWidth: 1, borderRadius: 12 },
  bannerError: { borderColor: "rgba(244,63,94,0.25)", backgroundColor: "rgba(244,63,94,0.08)" },
  bannerSuccess: { borderColor: "rgba(52,211,153,0.25)", backgroundColor: "rgba(52,211,153,0.08)" },
  bannerText: { color: "#f3d9d9", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  historyCard: { gap: 5, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.06)" },
  historyAmount: { color: "#f3f5f7", fontFamily: fonts.semibold, fontSize: 12 },
  warningBox: { gap: 5, padding: 11, borderWidth: 1, borderColor: "rgba(234,179,8,0.22)", borderRadius: 12, backgroundColor: "rgba(234,179,8,0.08)" },
  warningTitle: { color: "#f2d394", fontFamily: fonts.semibold, fontSize: 10 },
  warningText: { color: "#e6ce9c", fontFamily: fonts.body, fontSize: 9, lineHeight: 14 },
  buttonRow: { flexDirection: "row", gap: 9, marginTop: 5 },
  methodCard: { minHeight: 60, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 9, padding: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 13, backgroundColor: "#080c13" },
  methodSelected: { borderColor: "rgba(209,171,85,0.5)", backgroundColor: "rgba(209,171,85,0.08)" },
  methodCopy: { flex: 1, gap: 4 },
  methodTitle: { color: "#f2f4f6", fontFamily: fonts.semibold, fontSize: 10 },
  successIcon: { width: 48, height: 48, alignItems: "center", justifyContent: "center", alignSelf: "center", borderRadius: 24, backgroundColor: "#58d99f" },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.72)", padding: 10 },
  bankSheet: { maxHeight: "85%", gap: 12, padding: 15, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", borderRadius: 20, backgroundColor: "#0b0f18" },
  sheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  confirmTitle: { color: "#f5f7fa", fontFamily: fonts.display, fontSize: 17 },
  searchBox: { minHeight: 43, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 12, backgroundColor: "#060910" },
  searchInput: { flex: 1, minWidth: 0, color: "#f3f5f7", fontFamily: fonts.body, fontSize: 11 },
  bankRow: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.06)" },
  bankName: { color: "#e7ebef", fontFamily: fonts.medium, fontSize: 10 },
});
