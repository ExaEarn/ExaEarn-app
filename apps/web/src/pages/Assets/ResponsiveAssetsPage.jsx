import React from "react";
import AppShell from "../../layouts/AppShell";

export default function ResponsiveAssetsPage({
  AssetsComponent,
  user,
  portfolioValue,
  portfolioCurrency,
  portfolioLoading,
  unreadNotifications,
  onBack,
  onNavigate,
  onNotificationOpen,
  onProfileOpen,
  onOpenSend,
  onOpenAddFunds,
  onOpenSwap,
  onOpenWithdraw,
  onOpenTransactions,
  onOpenTrade,
}) {
  return (
    <AppShell
      className="assets-shell"
      currentPage="assets"
      onPageChange={onNavigate}
      user={user}
      portfolioValue={portfolioValue}
      portfolioCurrency={portfolioCurrency}
      portfolioLoading={portfolioLoading}
      unreadNotifications={unreadNotifications}
      onNotificationOpen={onNotificationOpen}
      onProfileOpen={onProfileOpen}
      hideHeader
    >
      {AssetsComponent ? (
        <AssetsComponent
          onBack={onBack}
          onOpenSend={onOpenSend}
          onOpenAddFunds={onOpenAddFunds}
          onOpenSwap={onOpenSwap}
          onOpenWithdraw={onOpenWithdraw}
          onOpenTransactions={onOpenTransactions}
          onOpenTrade={onOpenTrade}
        />
      ) : null}
    </AppShell>
  );
}
