import "./moneyHome.css";

export default function ExperienceSwitcher({ mode, onChange }) {
  return (
    <div className="money-mode-switch" role="group" aria-label="Choose dashboard mode">
      {["exchange", "money"].map((item) => (
        <button
          type="button"
          key={item}
          aria-pressed={mode === item}
          className={mode === item ? "is-selected" : ""}
          onClick={() => onChange(item)}
        >
          {item === "exchange" ? "Exchange" : "Money"}
        </button>
      ))}
    </div>
  );
}
