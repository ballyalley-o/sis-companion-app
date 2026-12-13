// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config')
const expoConfig = require('eslint-config-expo/flat')

module.exports = defineConfig([
  expoConfig,
  {
    files: ['**/*.cjs', 'script/**/*.js', '*.config.js'],
    languageOptions: { globals: { __dirname: 'readonly', __filename: 'readonly', Buffer: 'readonly' } },
  },
  {
    ignores: ['dist/**', 'web-build/**', '.expo/**', '.metro-cache/**', 'script/**/vendor/**'],
  },
])
