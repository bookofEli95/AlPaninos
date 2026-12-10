// The app's settings live in app.json; this only adds what can't be written
// there. Android notifications need Firebase's google-services.json: on
// Expo's build servers it comes from the GOOGLE_SERVICES_JSON file variable
// (expo.dev > the project > Environment variables, "production"), and on a
// computer from apps/mobile/google-services.json if it's there. Without
// it, the app builds as before and Android phones just don't get
// notifications (iPhones don't need it). Never committed (.gitignore).
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const local = path.join(__dirname, 'google-services.json');
  const file = process.env.GOOGLE_SERVICES_JSON || (fs.existsSync(local) ? './google-services.json' : undefined);
  return file ? { ...config, android: { ...config.android, googleServicesFile: file } } : config;
};
