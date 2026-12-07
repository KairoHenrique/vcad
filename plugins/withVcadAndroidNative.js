const { withAndroidManifest } = require('expo/config-plugins');

const HEALTH_AND_BLE_PERMISSIONS = [
  'android.permission.VIBRATE',
  'android.permission.BLUETOOTH',
  'android.permission.BLUETOOTH_ADMIN',
  'android.permission.BLUETOOTH_SCAN',
  'android.permission.BLUETOOTH_CONNECT',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.health.READ_STEPS',
  'android.permission.health.READ_ACTIVE_CALORIES_BURNED',
  'android.permission.health.READ_TOTAL_CALORIES_BURNED',
  'android.permission.health.READ_EXERCISE',
  'android.permission.health.READ_HEART_RATE',
  'android.permission.health.READ_RESTING_HEART_RATE',
  'android.permission.health.READ_SLEEP',
  'android.permission.health.READ_WEIGHT',
  'android.permission.health.READ_BODY_FAT',
  'android.permission.health.READ_LEAN_BODY_MASS',
];

const QUERY_PACKAGES = [
  'com.google.android.apps.healthdata',
  'com.sec.android.app.shealth',
];

function ensureUsesPermissions(manifest, permissions) {
  if (!manifest['uses-permission']) {
    manifest['uses-permission'] = [];
  }

  for (const perm of permissions) {
    const exists = manifest['uses-permission'].some(
      (item) => item.$ && item.$['android:name'] === perm
    );
    if (!exists) {
      manifest['uses-permission'].push({
        $: { 'android:name': perm },
      });
    }
  }
}

function ensureBleFeature(manifest) {
  if (!manifest['uses-feature']) {
    manifest['uses-feature'] = [];
  }
  const hasBle = manifest['uses-feature'].some(
    (item) => item.$ && item.$['android:name'] === 'android.hardware.bluetooth_le'
  );
  if (!hasBle) {
    manifest['uses-feature'].push({
      $: {
        'android:name': 'android.hardware.bluetooth_le',
        'android:required': 'false',
      },
    });
  }
}

function ensureQueries(manifest, packageNames) {
  if (!manifest.queries) {
    manifest.queries = [{ package: [], intent: [] }];
  }
  const firstQuery = manifest.queries[0];
  if (!firstQuery.package) {
    firstQuery.package = [];
  }
  if (!firstQuery.intent) {
    firstQuery.intent = [];
  }

  for (const pkg of packageNames) {
    const exists = firstQuery.package.some(
      (p) => p.$ && p.$['android:name'] === pkg
    );
    if (!exists) {
      firstQuery.package.push({
        $: { 'android:name': pkg },
      });
    }
  }

  const rationaleAction = 'androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE';
  const hasRationaleQuery = firstQuery.intent.some(
    (intentObj) =>
      Array.isArray(intentObj.action) &&
      intentObj.action.some((a) => a.$ && a.$['android:name'] === rationaleAction)
  );
  if (!hasRationaleQuery) {
    firstQuery.intent.push({
      action: [{ $: { 'android:name': rationaleAction } }],
    });
  }
}

function ensureSoftInputResize(manifest) {
  const app = manifest.application?.[0];
  if (!app || !Array.isArray(app.activity)) return;
  for (const activity of app.activity) {
    if (!activity.$) continue;
    // Teclado redimensiona a janela em vez de cobrir inputs / composer
    activity.$['android:windowSoftInputMode'] = 'adjustResize';
  }
}

module.exports = function withVcadAndroidNative(config) {
  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;
    ensureUsesPermissions(manifest, HEALTH_AND_BLE_PERMISSIONS);
    ensureBleFeature(manifest);
    ensureQueries(manifest, QUERY_PACKAGES);
    ensureSoftInputResize(manifest);
    return modConfig;
  });
};
