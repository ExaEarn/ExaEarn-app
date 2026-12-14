import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Check, ChevronDown, Globe2, Search, X } from "lucide-react";
import { activateLanguage, getIntlLocale, isLanguageAvailable, languages, type LanguageCode, tx } from "../i18n";
import "flag-icons/css/flag-icons.min.css";

export default function LanguageSelector() {
  const { i18n: activeI18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [error, setError] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const language = languages.find((item) => item.code === activeI18n.resolvedLanguage) || languages[0];
  const normalizeSearch = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase(getIntlLocale());
  const searchTerm = normalizeSearch(query.trim());
  const filtered = useMemo(
    () => languages.filter((item) =>
      normalizeSearch(`${item.nativeName} ${item.name} ${item.code}`).includes(searchTerm),
    ),
    [language.code, searchTerm],
  );

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    window.requestAnimationFrame(() => searchRef.current?.focus());
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (filtered.length) setActiveIndex(Math.max(0, filtered.findIndex((item) => item.code === language.code)));
    else setActiveIndex(0);
  }, [filtered, language.code]);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const selectLanguage = async (code: LanguageCode) => {
    setError("");
    if (!isLanguageAvailable(code)) {
      setError(tx("This language is unavailable until its translations are complete."));
      return;
    }
    try {
      await activateLanguage(code);
      setOpen(false);
      triggerRef.current?.focus();
    } catch (reason) {
      console.error("Language resource could not be activated", reason);
      setError(tx("This language is unavailable until its translations are complete."));
    }
  };

  const onSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && filtered.length) {
      event.preventDefault();
      const next = (activeIndex + 1) % filtered.length;
      setActiveIndex(next);
      optionRefs.current[next]?.focus();
    } else if (event.key === "ArrowUp" && filtered.length) {
      event.preventDefault();
      const next = (activeIndex - 1 + filtered.length) % filtered.length;
      setActiveIndex(next);
      optionRefs.current[next]?.focus();
    }
  };

  const onOptionKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const next = event.key === "ArrowDown"
      ? (index + 1) % filtered.length
      : (index - 1 + filtered.length) % filtered.length;
    setActiveIndex(next);
    optionRefs.current[next]?.focus();
  };

  return (
    <>
      <button
        ref={triggerRef}
        className="language-trigger"
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${tx("Select language")}: ${language.nativeName}`}
        onClick={() => { setOpen(true); setQuery(""); setError(""); }}
      >
        <Globe2 size={17} aria-hidden="true" />
        <span>{language.code.toUpperCase()}</span>
        <ChevronDown size={13} aria-hidden="true" />
      </button>
      {open ? createPortal(
        <div className="language-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
          <section
            className="language-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="language-dialog-title"
            onKeyDown={(event) => {
              if (event.key !== "Tab") return;
              const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
                'button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])',
              )).filter((element) => element.getClientRects().length > 0);
              const first = focusable[0];
              const last = focusable[focusable.length - 1];
              if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last?.focus();
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first?.focus();
              }
            }}
          >
            <header className="language-dialog-head">
              <div>
                <span>{tx("LANGUAGE & REGION")}</span>
                <h2 id="language-dialog-title">{tx("Choose your language")}</h2>
              </div>
              <button ref={closeRef} type="button" className="language-close" onClick={close} aria-label={tx("Close language selector")}>
                <X size={20} aria-hidden="true" />
              </button>
            </header>
            <label className="language-search">
              <Search size={17} aria-hidden="true" />
              <span className="sr-only">{tx("Search languages")}</span>
              <input
                ref={searchRef}
                type="search"
                role="combobox"
                aria-expanded="true"
                aria-controls="language-options"
                aria-activedescendant={filtered[activeIndex] ? `language-${filtered[activeIndex].code}` : undefined}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={onSearchKeyDown}
                placeholder={tx("Search languages")}
              />
            </label>
            <div className="language-options" id="language-options" role="listbox" aria-label={tx("Available languages")}>
              {filtered.map((item, index) => {
                const selected = item.code === language.code;
                const available = isLanguageAvailable(item.code);
                return (
                  <button
                    ref={(element) => { optionRefs.current[index] = element; }}
                    id={`language-${item.code}`}
                    key={item.code}
                    className={`language-option${selected ? " is-selected" : ""}${available ? "" : " is-unavailable"}`}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    aria-disabled={!available}
                    aria-describedby={available ? undefined : `language-unavailable-${item.code}`}
                    tabIndex={activeIndex === index ? 0 : -1}
                    onFocus={() => setActiveIndex(index)}
                    onKeyDown={(event) => onOptionKeyDown(event, index)}
                    onClick={() => void selectLanguage(item.code)}
                  >
                    <span className={`fi fi-${item.flag}`} aria-hidden="true" />
                    <span className="language-option-names">
                      <strong lang={item.code} dir={item.direction}>{item.nativeName}</strong>
                      <small>{item.name}</small>
                      {!available ? <small id={`language-unavailable-${item.code}`} className="language-option-status">{tx("Not yet available")}</small> : null}
                    </span>
                    <small className="language-option-code">{item.code.toUpperCase()}</small>
                    {selected ? <Check size={17} aria-hidden="true" /> : null}
                  </button>
                );
              })}
              {!filtered.length ? <p className="language-empty">{tx("No languages found.")}</p> : null}
            </div>
            <p className="language-review-note">{tx("Translations are provided for convenience. Financial and legal content may require professional review.")}</p>
            {error ? <p className="language-error" role="alert">{error}</p> : null}
          </section>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
