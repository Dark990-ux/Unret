/**
 * App settings (app.json) plus checks for store builds.
 *
 * A store build (`eas build --profile production` or `preview`) must talk to the real API over HTTPS: the
 * address is built into the app and cannot be changed afterwards. EXPO_PUBLIC_API_URL is set per build
 * profile in eas.json. Development (`expo start`) keeps working with a local address.
 */
module.exports = ({ config }) => {
  const profile = process.env.EAS_BUILD_PROFILE;
  const api = process.env.EXPO_PUBLIC_API_URL ?? '';
  if (profile === 'production' || profile === 'preview') {
    const problem = !api ? 'EXPO_PUBLIC_API_URL is not set'
      : !/^https:\/\//.test(api) ? `EXPO_PUBLIC_API_URL must start with https:// (it is ${api})`
      : /localhost|127\.0\.0\.1|192\.168\.|10\.0\./.test(api) ? `EXPO_PUBLIC_API_URL points to a computer on your network (${api}), not the public API`
      : null;
    if (problem) throw new Error(`Cannot build the "${profile}" app: ${problem}. Set it in eas.json (build.${profile}.env).`);
  }
  return {
    ...config,
    extra: { ...config.extra, ...(api ? { apiUrl: api } : {}), ...(process.env.EAS_PROJECT_ID ? { eas: { projectId: process.env.EAS_PROJECT_ID } } : {}) },
  };
};
