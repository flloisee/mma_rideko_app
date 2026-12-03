// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // ._* are macOS AppleDouble sidecars that this volume writes next to every
    // file; they are binary and are not source.
    ignores: ['dist/*', '**/._*', 'src/data/generated/*'],
  },
]);
