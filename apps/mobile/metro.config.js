const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");
const fs = require("fs");
const path = require("path");

const config = getDefaultConfig(__dirname);
const packageJson = require("./package.json");
const reactNativeWebPackage = require.resolve("react-native-web/package.json", { paths: [__dirname] });
const reactNativeWebDependencies = require(reactNativeWebPackage).dependencies || {};
const reactNativeWebDependencyNames = new Set(Object.keys(reactNativeWebDependencies));
const reactNativeWebDependencyFolders = [...reactNativeWebDependencyNames].map((dependencyName) =>
  path.dirname(require.resolve(`${dependencyName}/package.json`, { paths: [path.dirname(reactNativeWebPackage)] })),
);
const dependencyFolders = Object.keys({
  ...packageJson.dependencies,
  ...packageJson.devDependencies,
})
  .map((packageName) => path.resolve(__dirname, "node_modules", packageName))
  .filter((packagePath) => fs.existsSync(packagePath))
  .map((packagePath) => fs.realpathSync(packagePath));
config.watchFolders = [
  path.resolve(__dirname, "../../packages/config"),
  path.resolve(__dirname, "../web/src/assets/images"),
  path.resolve(__dirname, "../../node_modules/.pnpm/node_modules"),
  path.resolve(__dirname, "node_modules/.pnpm"),
  path.resolve(__dirname, "../../node_modules/.pnpm"),
  ...new Set(dependencyFolders),
  ...reactNativeWebDependencyFolders,
].filter((watchFolder) => fs.existsSync(watchFolder));
// Metro can miss imports when pnpm's virtual-store links cross workspace
// package roots. Retry unresolved imports with Node's resolver and watch the
// virtual stores so Metro can hash the resolved files.
const metroResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  try {
    return metroResolveRequest
      ? metroResolveRequest(context, moduleName, platform)
      : context.resolveRequest(context, moduleName, platform);
  } catch (error) {
    const resolutionPaths = [
      path.dirname(context.originModulePath || reactNativeWebPackage),
      path.dirname(reactNativeWebPackage),
      __dirname,
      path.resolve(__dirname, "node_modules/.pnpm/node_modules"),
      path.resolve(__dirname, "../../node_modules/.pnpm/node_modules"),
    ];
    try {
      const filePath = require.resolve(moduleName, { paths: resolutionPaths });
      return { type: "sourceFile", filePath };
    } catch {
      throw error;
    }
  }
};

module.exports = withNativeWind(config, { input: "./global.css" });
