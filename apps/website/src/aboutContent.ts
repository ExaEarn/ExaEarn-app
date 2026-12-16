export type AboutLeader = {
  name: string;
  role: string;
  biography: string;
  portrait?: string;
};

export type AboutMilestone = {
  label: string;
  title: string;
  description: string;
  status: "available" | "in-development" | "aspiration";
};

// Publish leadership and dated milestones only after the company has approved
// names, biographies, portraits, and dates for the public website.
export const aboutLeadership: AboutLeader[] = [];
export const aboutMilestones: AboutMilestone[] = [
  {
    label: "Available today",
    title: "A connected financial platform",
    description: "ExaEarn brings digital-asset markets, payments, conversion, P2P, learning, and other services together under one product ecosystem.",
    status: "available",
  },
  {
    label: "In development",
    title: "New capabilities, carefully introduced",
    description: "Products and integrations move forward as their operational, provider, and eligibility requirements are met.",
    status: "in-development",
  },
  {
    label: "Long-term ambition",
    title: "More connected access, across borders",
    description: "Our direction is to make useful financial technology easier to reach, while respecting local rules and user choice.",
    status: "aspiration",
  },
];

export const aboutContacts = {
  careers: "/careers",
  media: "/support",
  partnerships: "/support",
};
