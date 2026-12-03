// https://docs.expo.dev/guides/customizing-metro/
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// macOS writes AppleDouble sidecars (._foo.tsx) next to files on external
// volumes. They are binary resource forks, and Expo Router's require.context
// would otherwise try to parse them as routes.
config.resolver.blockList = [/\/\._[^/]+$/];

module.exports = config;
