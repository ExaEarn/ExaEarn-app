import { useMemo, useState } from "react";
import { ArrowLeft, ChevronRight, Search, X } from "lucide-react";
import {
  filterServices,
  isServiceActionable,
  recommendServices,
  SERVICE_AVAILABILITY,
  SERVICE_CATEGORIES,
  SERVICE_REGISTRY,
} from "./serviceDirectoryRegistry.js";
import "./servicesHub.css";

const availabilityLabels = {
  [SERVICE_AVAILABILITY.AVAILABLE]: "Available",
  [SERVICE_AVAILABILITY.REQUIRES_VERIFICATION]: "Requires verification",
  [SERVICE_AVAILABILITY.PREVIEW]: "Preview only",
  [SERVICE_AVAILABILITY.RESTRICTED]: "Restricted",
  [SERVICE_AVAILABILITY.COMING_SOON]: "Coming soon",
};

function ServiceCard({ service, onNavigate }) {
  const Icon = service.icon;
  const actionable = isServiceActionable(service);
  const availability = availabilityLabels[service.availability] || availabilityLabels[SERVICE_AVAILABILITY.RESTRICTED];

  return (
    <button
      type="button"
      className={`service-hub-card${actionable ? "" : " is-unavailable"}`}
      aria-disabled={!actionable}
      aria-label={`${service.name}. ${availability}. ${service.description}`}
      onClick={() => {
        if (actionable) onNavigate(service.route);
      }}
    >
      <span className="service-hub-card-icon" aria-hidden="true"><Icon size={20} /></span>
      <span className="service-hub-card-status">{availability}</span>
      <strong>{service.name}</strong>
      <span className="service-hub-card-description">{service.description}</span>
      {actionable ? <ChevronRight className="service-hub-card-arrow" size={16} aria-hidden="true" /> : null}
    </button>
  );
}

export default function ServicesHub({
  onBack,
  onNavigate,
  primaryIntent = null,
  selectedIntents = [],
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const recommendations = useMemo(
    () => recommendServices(primaryIntent, selectedIntents),
    [primaryIntent, selectedIntents],
  );
  const filteredServices = useMemo(
    () => filterServices(SERVICE_REGISTRY, query, category),
    [category, query],
  );
  const personalized = Boolean(primaryIntent || selectedIntents.length);

  return (
    <main className="services-hub">
      <header className="services-hub-header">
        <div className="services-hub-header-inner">
          <button type="button" className="services-hub-back" onClick={onBack} aria-label="Back to Home">
            <ArrowLeft size={19} aria-hidden="true" />
          </button>
          <h1>All Services</h1>
          <span className="services-hub-header-spacer" aria-hidden="true" />
        </div>
      </header>

      <div className="services-hub-content">
        <section className="services-hub-intro" aria-labelledby="services-hub-title">
          <span className="services-hub-eyebrow">ONE ACCOUNT · ONE WALLET · MANY EXPERIENCES</span>
          <h2 id="services-hub-title">Everything you can do with ExaEarn.</h2>
          <p>Explore connected services from one place. Account and product eligibility checks still apply.</p>
        </section>

        <div className="services-hub-search" role="search">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search ExaEarn services"
            aria-label="Search ExaEarn services"
          />
          {query ? (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear service search">
              <X size={17} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <section className="services-hub-recommendations" aria-labelledby="services-hub-recommendations-title">
          <div className="services-hub-section-heading">
            <div>
              <h2 id="services-hub-recommendations-title">For You</h2>
              <p>{personalized ? "Based on your onboarding interests." : "A balanced starting point across ExaEarn services."}</p>
            </div>
          </div>
          <div className="services-hub-grid services-hub-grid-featured" aria-label="Recommended services">
            {recommendations.map((service) => (
              <ServiceCard key={service.id} service={service} onNavigate={onNavigate} />
            ))}
          </div>
        </section>

        <nav className="services-hub-categories" aria-label="Filter services by category">
          {SERVICE_CATEGORIES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={category === item.id}
              className={category === item.id ? "is-selected" : ""}
              onClick={() => setCategory(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <section className="services-hub-directory" aria-labelledby="services-hub-directory-title" aria-live="polite">
          <div className="services-hub-section-heading">
            <div>
              <h2 id="services-hub-directory-title">{category === "all" ? "All Services" : `${SERVICE_CATEGORIES.find((item) => item.id === category)?.label || "Services"} Services`}</h2>
              <p>{filteredServices.length} {filteredServices.length === 1 ? "service" : "services"}</p>
            </div>
          </div>
          {filteredServices.length ? (
            <div className="services-hub-grid">
              {filteredServices.map((service) => (
                <ServiceCard key={service.id} service={service} onNavigate={onNavigate} />
              ))}
            </div>
          ) : (
            <div className="services-hub-empty" role="status">
              <Search size={20} aria-hidden="true" />
              <strong>No services found</strong>
              <span>Try another name, category, or search term.</span>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
