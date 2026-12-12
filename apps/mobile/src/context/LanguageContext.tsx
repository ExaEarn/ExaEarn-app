import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { I18nManager } from "react-native";
import * as SecureStore from "expo-secure-store";
import {
  DEFAULT_LANGUAGE_CODE,
  LANGUAGE_STORAGE_KEY,
  getLanguageByCode,
  resolvePreferredLanguage,
  type SupportedLanguage,
} from "@exaearn/config";

type LanguageContextValue = {
  language: SupportedLanguage;
  languageCode: string;
  setLanguageCode: (code: string) => void;
  t: (text: string) => string;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

function readStoredLanguage(): string | null {
  try {
    const storage = (globalThis as typeof globalThis & { localStorage?: Storage }).localStorage;
    return storage?.getItem(LANGUAGE_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

function writeStoredLanguage(code: string): void {
  try {
    const storage = (globalThis as typeof globalThis & { localStorage?: Storage }).localStorage;
    storage?.setItem(LANGUAGE_STORAGE_KEY, code);
  } catch {
    // Native builds use the in-memory fallback until AsyncStorage is installed.
  }
}

function browserLanguageCandidates(): string[] {
  const navigatorValue = (globalThis as typeof globalThis & { navigator?: { language?: string; languages?: string[] } }).navigator;
  return Array.from(navigatorValue?.languages || [navigatorValue?.language || DEFAULT_LANGUAGE_CODE]);
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [languageCode, setLanguageCodeState] = useState(DEFAULT_LANGUAGE_CODE);
  const [languageReady, setLanguageReady] = useState(false);
  const language = useMemo(() => getLanguageByCode(languageCode), [languageCode]);

  useEffect(() => {
    let active = true;
    void SecureStore.getItemAsync(LANGUAGE_STORAGE_KEY).catch(() => null).then((stored) => {
      if (!active) return;
      const preferred = stored || readStoredLanguage() || browserLanguageCandidates()[0] || DEFAULT_LANGUAGE_CODE;
      setLanguageCodeState(resolvePreferredLanguage([preferred, DEFAULT_LANGUAGE_CODE]));
      setLanguageReady(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (languageReady) {
      writeStoredLanguage(language.code);
      void SecureStore.setItemAsync(LANGUAGE_STORAGE_KEY, language.code).catch(() => undefined);
    }
    I18nManager.allowRTL(language.direction === "rtl");
  }, [language.code, language.direction, languageReady]);

  const value = useMemo(
    () => ({
      language,
      languageCode,
      setLanguageCode: (code: string) => setLanguageCodeState(getLanguageByCode(code).code),
      t: (text: string) => translateMobileText(text, languageCode),
    }),
    [language, languageCode],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

const translations: Record<string, Record<string, string>> = {
  fr: { "Home": "Accueil", "Markets": "Marchés", "Trade": "Échanger", "Assets": "Actifs", "Settings": "Paramètres", "Profile": "Profil", "Search": "Rechercher", "Save Changes": "Enregistrer les modifications", "Close": "Fermer", "Cancel": "Annuler", "Continue": "Continuer", "Back": "Retour", "Notifications": "Notifications", "Support": "Assistance", "Security": "Sécurité", "Deposit": "Dépôt", "Withdraw": "Retrait", "Send": "Envoyer", "Receive": "Recevoir", "Activity": "Activité", "Loading...": "Chargement...", "Retry": "Réessayer", "Login": "Connexion", "Email": "E-mail", "Password": "Mot de passe" },
  es: { "Home": "Inicio", "Markets": "Mercados", "Trade": "Operar", "Assets": "Activos", "Settings": "Configuración", "Profile": "Perfil", "Search": "Buscar", "Save Changes": "Guardar cambios", "Close": "Cerrar", "Cancel": "Cancelar", "Continue": "Continuar", "Back": "Atrás", "Notifications": "Notificaciones", "Support": "Ayuda", "Security": "Seguridad", "Deposit": "Depositar", "Withdraw": "Retirar", "Send": "Enviar", "Receive": "Recibir", "Activity": "Actividad", "Loading...": "Cargando...", "Retry": "Reintentar", "Login": "Iniciar sesión", "Email": "Correo electrónico", "Password": "Contraseña" },
  pt: { "Home": "Início", "Markets": "Mercados", "Trade": "Negociar", "Assets": "Ativos", "Settings": "Configurações", "Profile": "Perfil", "Search": "Pesquisar", "Save Changes": "Salvar alterações", "Close": "Fechar", "Cancel": "Cancelar", "Continue": "Continuar", "Back": "Voltar", "Notifications": "Notificações", "Support": "Suporte", "Security": "Segurança", "Deposit": "Depositar", "Withdraw": "Retirar", "Send": "Enviar", "Receive": "Receber", "Activity": "Atividade", "Loading...": "Carregando...", "Retry": "Tentar novamente", "Login": "Entrar", "Email": "E-mail", "Password": "Senha" },
  de: { "Home": "Startseite", "Markets": "Märkte", "Trade": "Handeln", "Assets": "Vermögen", "Settings": "Einstellungen", "Profile": "Profil", "Search": "Suchen", "Save Changes": "Änderungen speichern", "Close": "Schließen", "Cancel": "Abbrechen", "Continue": "Weiter", "Back": "Zurück", "Notifications": "Mitteilungen", "Support": "Support", "Security": "Sicherheit", "Deposit": "Einzahlen", "Withdraw": "Auszahlen", "Send": "Senden", "Receive": "Empfangen", "Activity": "Aktivität", "Loading...": "Wird geladen...", "Retry": "Erneut versuchen", "Login": "Anmelden", "Email": "E-Mail", "Password": "Passwort" },
  ar: { "Home": "الرئيسية", "Markets": "الأسواق", "Trade": "تداول", "Assets": "الأصول", "Settings": "الإعدادات", "Profile": "الملف الشخصي", "Search": "بحث", "Save Changes": "حفظ التغييرات", "Close": "إغلاق", "Cancel": "إلغاء", "Continue": "متابعة", "Back": "رجوع", "Notifications": "الإشعارات", "Support": "الدعم", "Security": "الأمان", "Deposit": "إيداع", "Withdraw": "سحب", "Send": "إرسال", "Receive": "استلام", "Activity": "النشاط", "Loading...": "جارٍ التحميل...", "Retry": "إعادة المحاولة", "Login": "تسجيل الدخول", "Email": "البريد الإلكتروني", "Password": "كلمة المرور" },
};

function translateMobileText(text: string, languageCode: string): string {
  if (languageCode === "en") return text;
  const catalog = translations[languageCode];
  if (!catalog) return text;
  return catalog[text] || text.replace(/\b(Home|Markets|Trade|Assets|Settings|Profile|Search|Close|Cancel|Continue|Back|Notifications|Support|Security|Deposit|Withdraw|Send|Receive|Activity|Login|Email|Password)\b/g, (word) => catalog[word] || word);
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("useLanguage must be used within LanguageProvider");
  }
  return context;
}
