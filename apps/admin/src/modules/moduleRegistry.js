import { DashboardPage } from "../pages/DashboardPage";
import { ModulePage } from "../pages/ModulePage";
import { ContentManagerPage } from "../pages/ContentManagerPage";
import { FlightGameOperationsPage } from "../pages/FlightGameOperationsPage";
import { NotificationOperationsPage } from "../pages/NotificationOperationsPage";
import { SupportOperationsPage } from "../pages/SupportOperationsPage";
import { CrowdfundingOperationsPage } from "../pages/CrowdfundingOperationsPage";
import { DeveloperProductionAccessPage } from "../pages/DeveloperProductionAccessPage";
import { ExaPayOfflineOperationsPage } from "../pages/ExaPayOfflineOperationsPage";
import { ExaLaunchAdminPage } from "../pages/ExaLaunchAdminPage";
import { MobileAppWaitlistPage } from "../pages/MobileAppWaitlistPage";
import { CareersAdminPage } from "../pages/CareersAdminPage";
import { PartnershipsAdminPage } from "../pages/PartnershipsAdminPage";
import { LegalDocumentsAdminPage } from "../pages/LegalDocumentsAdminPage";
import { FeesPricingAdminPage } from "../pages/FeesPricingAdminPage";
import { StatusManagementAdminPage } from "../pages/StatusManagementAdminPage";

export const routeRegistry = {
  "/admin": { key: "dashboard", element: DashboardPage },
  "/admin/dashboard": { key: "dashboard", element: DashboardPage },
  "/admin/launchpad": { key: "launchpad", element: ExaLaunchAdminPage },
  "/admin/mobile-app-waitlist": { key: "mobile-app-waitlist", element: MobileAppWaitlistPage },
  "/admin/users": { key: "users", element: ModulePage },
  "/admin/careers": { key: "careers", element: CareersAdminPage },
  "/admin/partnerships": { key: "partnerships", element: PartnershipsAdminPage },
  "/admin/legal": { key: "legal", element: LegalDocumentsAdminPage },
  "/admin/fees-pricing": { key: "fees-pricing", element: FeesPricingAdminPage },
  "/admin/wallets": { key: "wallets", element: ModulePage },
  "/admin/transactions": { key: "transactions", element: ModulePage },
  "/admin/trading": { key: "trading", element: ModulePage },
  "/admin/exaai": { key: "exaai", element: ModulePage },
  "/admin/listing-center": { key: "listing-center", element: ModulePage },
  "/admin/institutional": { key: "institutional", element: ModulePage },
  "/admin/developer-production": { key: "developer-production", element: DeveloperProductionAccessPage },
  "/admin/otc": { key: "otc", element: ModulePage },
  "/admin/market-makers": { key: "market-makers", element: ModulePage },
  "/admin/margin": { key: "margin", element: ModulePage },
  "/admin/p2p": { key: "p2p", element: ModulePage },
  "/admin/staking": { key: "staking", element: ModulePage },
  "/admin/rewards": { key: "rewards", element: ModulePage },
  "/admin/nft": { key: "nft", element: ModulePage },
  "/admin/agritech": { key: "agritech", element: ModulePage },
  "/admin/edtech": { key: "edtech", element: ModulePage },
  "/admin/crowdfunding": { key: "crowdfunding", element: CrowdfundingOperationsPage },
  "/admin/games-flight": { key: "games-flight", element: FlightGameOperationsPage },
  "/admin/giftcard": { key: "giftcard", element: ModulePage },
  "/admin/exacard": { key: "exacard", element: ModulePage },
  "/admin/exapay": { key: "exapay", element: ModulePage },
  "/admin/exapay-offline": { key: "exapay-offline", element: ExaPayOfflineOperationsPage },
  "/admin/campaigns": { key: "campaigns", element: ContentManagerPage },
  "/admin/kyc": { key: "kyc", element: ModulePage },
  "/admin/treasury": { key: "treasury", element: ModulePage },
  "/admin/notifications": { key: "notifications", element: NotificationOperationsPage },
  "/admin/support": { key: "support", element: SupportOperationsPage },
  "/admin/logs": { key: "logs", element: ModulePage },
  "/admin/security": { key: "security", element: ModulePage },
  "/admin/admins": { key: "admins", element: ModulePage },
  "/admin/roles": { key: "roles", element: ModulePage },
  "/admin/permissions": { key: "permissions", element: ModulePage },
  "/admin/settings": { key: "settings", element: ModulePage },
  "/admin/system-monitor": { key: "system-monitor", element: StatusManagementAdminPage },
};

