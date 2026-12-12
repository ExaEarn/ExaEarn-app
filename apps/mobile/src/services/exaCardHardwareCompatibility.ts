export type ExaCardHardwareCompatibility = {
  programmableApplet: false;
  issuerPermissionRequired: true;
  nfcCommunicatesWithApp: false;
  secureElementVendorAccess: "UNKNOWN";
  cardholderAuthentication: "PROVIDER_DEFINED";
  exapayOfflineProtocolEligible: false;
  reason: string;
};

export function assessExaCardHardwareCompatibility(): ExaCardHardwareCompatibility {
  return {
    programmableApplet: false,
    issuerPermissionRequired: true,
    nfcCommunicatesWithApp: false,
    secureElementVendorAccess: "UNKNOWN",
    cardholderAuthentication: "PROVIDER_DEFINED",
    exapayOfflineProtocolEligible: false,
    reason: "Existing ExaCard flows remain provider-managed virtual/card processing. A standard Visa/Mastercard credential does not prove support for ExaPay custom Java Card applets.",
  };
}
