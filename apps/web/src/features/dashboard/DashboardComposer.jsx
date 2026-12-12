import React from "react";
import { ArrowRight, CheckCircle2, Sparkles } from "lucide-react";
import { composeDashboard } from "./dashboardRegistry";

export default function DashboardComposer({ preferences, state, onOpen, onPersonalize }) {
  const experiences = composeDashboard(preferences, state);

  const [primaryExperience, ...secondaryExperiences] = experiences;
  const renderMetric = (item) => {
    if (!item.metric) return null;
    const value = Number(item.state?.[item.metric] || 0);
    return (
      <div className="personalized-metric" aria-label={`${item.label} ${item.metricLabel}`}>
        <strong>{value}</strong>
        <span>{value ? item.metricLabel : `No ${item.metricLabel} yet`}</span>
      </div>
    );
  };

  return (
    <section className="personalized-dashboard" aria-label="Personalized dashboard experiences">
      <div className="personalized-heading">
        <div>
          <span><Sparkles size={14} /> {experiences.length ? "For you" : "All ExaEarn"}</span>
          <h2>{experiences.length ? "Your Experiences" : "Personalize your dashboard"}</h2>
        </div>
        <button type="button" className="dashboard-personalize-trigger" onClick={onPersonalize}>
          <Sparkles size={14} />
          Personalize
        </button>
      </div>

      {experiences.length ? <div className="personalized-workspace">
        <article className="personalized-primary-card">
          <div className="personalized-primary-copy">
            <div className="personalized-status"><CheckCircle2 size={15} /> Primary focus</div>
            <h3>{primaryExperience.label}</h3>
            <p>{primaryExperience.description}</p>
          </div>
          <div className="personalized-primary-action">
            {renderMetric(primaryExperience)}
            {primaryExperience.href ? <a href={primaryExperience.href}>
              Open <span>{primaryExperience.label}</span><ArrowRight size={15} />
            </a> : <button type="button" onClick={() => onOpen(primaryExperience.route)}>
              Open <span>{primaryExperience.label}</span><ArrowRight size={15} />
            </button>}
          </div>
        </article>

        {secondaryExperiences.length ? (
          <div className="personalized-shortcuts" aria-label="Other selected experiences">
            {secondaryExperiences.map((item) => {
              const content = <>
                <span>
                  <small>{item.availability === "partial" ? "Limited" : "Selected"}</small>
                  <strong>{item.label}</strong>
                </span>
                {renderMetric(item)}
                <ArrowRight size={15} />
              </>;
              return item.href
                ? <a key={item.key} href={item.href}>{content}</a>
                : <button key={item.key} type="button" onClick={() => onOpen(item.route)}>{content}</button>;
            })}
          </div>
        ) : null}
      </div> : <p className="personalized-empty">Choose the products and tools you want to see first.</p>}
    </section>
  );
}
