const {
  withAndroidManifest,
  withAppBuildGradle,
  withProjectBuildGradle,
} = require("@expo/config-plugins");

const GOOGLE_SERVICES_VERSION = "4.6.0";
const FIREBASE_BOM_VERSION = "35.2.0";

function withOfflineAndroidSecurity(manifestConfig) {
    const manifest = manifestConfig.modResults.manifest;
    manifest.$ = manifest.$ || {};
    manifest.$["xmlns:android"] = "http://schemas.android.com/apk/res/android";

    const permissions = [
      { name: "android.permission.ACCESS_NETWORK_STATE" },
      { name: "android.permission.BLUETOOTH", maxSdkVersion: "30" },
      { name: "android.permission.BLUETOOTH_ADMIN", maxSdkVersion: "30" },
      { name: "android.permission.BLUETOOTH_SCAN", usesPermissionFlags: "neverForLocation" },
      { name: "android.permission.BLUETOOTH_CONNECT" },
      { name: "android.permission.BLUETOOTH_ADVERTISE" },
      { name: "android.permission.ACCESS_FINE_LOCATION", maxSdkVersion: "30" },
    ];
    manifest["uses-permission"] = manifest["uses-permission"] || [];
    for (const permission of permissions) {
      const existing = manifest["uses-permission"].find(
        (entry) => entry.$?.["android:name"] === permission.name,
      );
      if (existing) {
        if (permission.maxSdkVersion) existing.$["android:maxSdkVersion"] = permission.maxSdkVersion;
        if (permission.usesPermissionFlags) existing.$["android:usesPermissionFlags"] = permission.usesPermissionFlags;
        continue;
      }
      const attrs = { "android:name": permission.name };
      if (permission.maxSdkVersion) attrs["android:maxSdkVersion"] = permission.maxSdkVersion;
      if (permission.usesPermissionFlags) attrs["android:usesPermissionFlags"] = permission.usesPermissionFlags;
      manifest["uses-permission"].push({ $: attrs });
    }

    manifest["uses-feature"] = manifest["uses-feature"] || [];
    const bleFeature = manifest["uses-feature"].find(
      (entry) => entry.$?.["android:name"] === "android.hardware.bluetooth_le",
    );
    if (bleFeature) {
      bleFeature.$["android:required"] = "false";
    } else {
      manifest["uses-feature"].push({
        $: {
          "android:name": "android.hardware.bluetooth_le",
          "android:required": "false",
        },
      });
    }

    const application = manifest.application?.[0];
    if (application) {
      application.$ = application.$ || {};
      application.$["android:allowBackup"] = "false";
      application["meta-data"] = application["meta-data"] || [];
      const updateCheck = application["meta-data"].find(
        (entry) => entry.$?.["android:name"] === "expo.modules.updates.EXPO_UPDATES_CHECK_ON_LAUNCH",
      );
      if (updateCheck) updateCheck.$["android:value"] = "NEVER";
    }
  return manifestConfig;
}

function withFirebaseAndroid(config) {
  config = withAndroidManifest(config, withOfflineAndroidSecurity);

  config = withProjectBuildGradle(config, (gradleConfig) => {
    gradleConfig.modResults.contents = gradleConfig.modResults.contents.replace(
      /classpath ['"]com\.google\.gms:google-services:[^'"]+['"]/,
      `classpath 'com.google.gms:google-services:${GOOGLE_SERVICES_VERSION}'`,
    );
    return gradleConfig;
  });

  return withAppBuildGradle(config, (gradleConfig) => {
    const analyticsDependency = `implementation 'com.google.firebase:firebase-analytics'`;
    if (!gradleConfig.modResults.contents.includes(analyticsDependency)) {
      gradleConfig.modResults.contents = gradleConfig.modResults.contents.replace(
        'dependencies {',
        `dependencies {\n    implementation platform('com.google.firebase:firebase-bom:${FIREBASE_BOM_VERSION}')\n    ${analyticsDependency}`,
      );
    }
    return gradleConfig;
  });
}

module.exports = withFirebaseAndroid;
module.exports.withOfflineAndroidSecurity = withOfflineAndroidSecurity;
