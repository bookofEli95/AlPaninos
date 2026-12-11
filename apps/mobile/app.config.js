// The app's settings live in app.json; this only adds what can't be written
// there.
//
// * Android notifications need Firebase's google-services.json: on Expo's
//   build servers it comes from the GOOGLE_SERVICES_JSON file variable
//   (expo.dev > the project > Environment variables, "production"), and on
//   a computer from apps/mobile/google-services.json if it's there. Without
//   it, the app builds as before and Android phones just don't get
//   notifications (iPhones don't need it). Never committed (.gitignore).
//
// * Google sign-in on iPhone, natively (lib/socialSignIn.ts): when
//   EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID is set (the iOS OAuth client ID from
//   Google Cloud), the build gets its URL scheme. The same variable turns
//   the native sign-in on in the app, so the two always match; without it,
//   Google sign-in uses the browser as before.
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  let next = config;

  const local = path.join(__dirname, 'google-services.json');
  const servicesFile = process.env.GOOGLE_SERVICES_JSON || (fs.existsSync(local) ? './google-services.json' : undefined);
  if (servicesFile) next = { ...next, android: { ...next.android, googleServicesFile: servicesFile } };

  const iosClientId = (process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '').trim();
  if (iosClientId) {
    const iosUrlScheme = `com.googleusercontent.apps.${iosClientId.replace(/\.apps\.googleusercontent\.com$/, '')}`;
    next = { ...next, plugins: [...(next.plugins || []), ['@react-native-google-signin/google-signin', { iosUrlScheme }]] };
  }

  return next;
};
