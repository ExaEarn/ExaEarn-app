const assert = require("node:assert/strict");
const test = require("node:test");
const { withOfflineAndroidSecurity } = require("./withFirebaseAndroid");

test("offline Android permissions, backup, and launch update policy are applied idempotently", () => {
  const manifestConfig = {
    modResults: {
      manifest: {
        $: { "xmlns:android": "http://schemas.android.com/apk/res/android" },
        "uses-permission": [
          { $: { "android:name": "android.permission.INTERNET" } },
          { $: { "android:name": "android.permission.BLUETOOTH_SCAN" } },
        ],
        application: [
          {
            $: { "android:allowBackup": "true" },
            "meta-data": [
              {
                $: {
                  "android:name": "expo.modules.updates.EXPO_UPDATES_CHECK_ON_LAUNCH",
                  "android:value": "ALWAYS",
                },
              },
            ],
          },
        ],
      },
    },
  };

  withOfflineAndroidSecurity(manifestConfig);
  withOfflineAndroidSecurity(manifestConfig);

  const { manifest } = manifestConfig.modResults;
  const permissions = manifest["uses-permission"];
  const permissionByName = new Map(permissions.map((entry) => [entry.$["android:name"], entry.$]));

  for (const permission of [
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.BLUETOOTH_SCAN",
    "android.permission.BLUETOOTH_CONNECT",
    "android.permission.BLUETOOTH_ADVERTISE",
  ]) {
    assert.ok(permissionByName.has(permission), `${permission} must exist`);
    assert.equal(permissions.filter((entry) => entry.$["android:name"] === permission).length, 1);
  }
  assert.equal(permissionByName.get("android.permission.BLUETOOTH_SCAN")["android:usesPermissionFlags"], "neverForLocation");
  assert.equal(permissionByName.get("android.permission.BLUETOOTH")["android:maxSdkVersion"], "30");
  assert.equal(permissionByName.get("android.permission.ACCESS_FINE_LOCATION")["android:maxSdkVersion"], "30");
  assert.equal(manifest["uses-feature"].find((entry) => entry.$["android:name"] === "android.hardware.bluetooth_le")["$"]["android:required"], "false");
  assert.equal(manifest.application[0].$["android:allowBackup"], "false");
  assert.equal(manifest.application[0]["meta-data"][0].$["android:value"], "NEVER");
});
