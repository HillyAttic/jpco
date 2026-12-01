/**
 * Extends the static app.json with the Google Maps key for react-native-maps.
 * Set EXPO_PUBLIC_GOOGLE_MAPS_API_KEY (Maps SDK for Android enabled) before
 * building; without it the app falls back to raster tiles on Android.
 */
module.exports = ({ config }) => {
  const key = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!key) return config;

  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      ['react-native-maps', { androidGoogleMapsApiKey: key }],
    ],
  };
};
