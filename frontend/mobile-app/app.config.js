// Configuration native Expo — clé Android transmise lors du build, jamais en dur.
const base = require('./app.json').expo;
module.exports = () => {
  const apiKey = (process.env.GOOGLE_MAPS_ANDROID_API_KEY || '').trim();
  const plugins = (base.plugins || []).filter((plugin) =>
    (Array.isArray(plugin) ? plugin[0] : plugin) !== 'react-native-maps');
  if (apiKey) {
    plugins.push(['react-native-maps', { androidGoogleMapsApiKey: apiKey }]);
  }
  const android = { ...(base.android || {}) };
  const config = { ...(android.config || {}) };
  const googleMaps = { ...(config.googleMaps || {}) };
  if (apiKey) googleMaps.apiKey = apiKey;
  else delete googleMaps.apiKey; // ne jamais laisser un placeholder REMPlACER...
  config.googleMaps = googleMaps;
  android.config = config;
  return { ...base, android, plugins };
};
