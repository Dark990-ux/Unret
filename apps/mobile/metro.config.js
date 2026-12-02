// Expo's default config already supports pnpm/yarn monorepos (watches the workspace root).
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The website uses React 19 and this app React 18 (Expo SDK 52). Both live in the same workspace, so
// a library in the shared node_modules could otherwise pick up the website's React. Always use the
// app's own copy, so the bundle contains exactly one React.
const PINNED = new Set(['react', 'react-dom', 'scheduler']);
const fromApp = path.join(__dirname, 'package.json');
const resolveDefault = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const pkg = moduleName.startsWith('@') ? moduleName.split('/').slice(0, 2).join('/') : moduleName.split('/')[0];
  const ctx = PINNED.has(pkg) ? { ...context, originModulePath: fromApp } : context;
  return resolveDefault ? resolveDefault(ctx, moduleName, platform) : context.resolveRequest(ctx, moduleName, platform);
};

module.exports = config;
