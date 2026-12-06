const { withAndroidManifest } = require('expo/config-plugins');

module.exports = function withFirebaseNotificationColorFix(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;

    manifest.$ = manifest.$ || {};
    manifest.$['xmlns:tools'] =
      'http://schemas.android.com/tools';

    const application = manifest.application?.[0];

    if (!application) {
      throw new Error('AndroidManifest: application introuvable');
    }

    application['meta-data'] = application['meta-data'] || [];

    const name =
      'com.google.firebase.messaging.default_notification_color';

    let notificationColor = application['meta-data'].find(
      (item) => item.$?.['android:name'] === name
    );

    if (!notificationColor) {
      notificationColor = { $: { 'android:name': name } };
      application['meta-data'].push(notificationColor);
    }

    notificationColor.$['android:resource'] =
      '@color/notification_icon_color';

    notificationColor.$['tools:replace'] =
      'android:resource';

    return config;
  });
};
