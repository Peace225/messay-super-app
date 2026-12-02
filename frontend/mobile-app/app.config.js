/**
 * MESSAY — Configuration Expo Android / EAS.
 * Les paramètres principaux proviennent de app.json.
 * La clé Google Maps est injectée au moment du build.
 */

module.exports = ({ config }) => {
  const googleMapsKey =
    (process.env.GOOGLE_MAPS_ANDROID_API_KEY || '').trim();

  const plugins = [...(config.plugins || [])].filter((plugin) => {
    const name = Array.isArray(plugin) ? plugin[0] : plugin;
    return name !== 'react-native-maps';
  });

  if (googleMapsKey) {
    plugins.push([
      'react-native-maps',
      {
        androidGoogleMapsApiKey: googleMapsKey,
      },
    ]);
  }

  const android = {
    ...(config.android || {}),
    config: {
      ...(config.android?.config || {}),
      googleMaps: {
        ...(config.android?.config?.googleMaps || {}),
      },
    },
  };

  // Éviter d'intégrer une clé de remplacement dans l'APK.
  if (googleMapsKey) {
    android.config.googleMaps.apiKey = googleMapsKey;
  } else {
    delete android.config.googleMaps.apiKey;
  }

  return {
    ...config,
    android,
    plugins,
  };
};
