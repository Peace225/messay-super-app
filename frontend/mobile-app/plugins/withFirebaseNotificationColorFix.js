const { withAndroidManifest } = require('@expo/config-plugins');

const META_NAME =
  'com.google.firebase.messaging.default_notification_color';

const COLOR_RESOURCE = '@color/notification_icon_color';

module.exports = function withFirebaseNotificationColorFix(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults;

    const application = manifest.manifest.application?.[0];

    if (!application) {
      throw new Error('Android application introuvable');
    }

    application['meta-data'] ||= [];

    const matches = application['meta-data'].filter(
      item => item.$?.['android:name'] === META_NAME
    );

    if (matches.length > 1) {
      throw new Error(
        'Plusieurs déclarations Firebase notification color détectées'
      );
    }

    let notificationColor = matches[0];

    if (!notificationColor) {
      notificationColor = {
        $: {
          'android:name': META_NAME,
        },
      };

      application['meta-data'].push(notificationColor);
    }

    notificationColor.$['android:resource'] = COLOR_RESOURCE;
    delete notificationColor.$['android:value'];

    notificationColor.$['tools:replace'] = 'android:resource';

    manifest.manifest.$ ||= {};
    manifest.manifest.$['xmlns:tools'] =
      'http://schemas.android.com/tools';

    return config;
  });
};
