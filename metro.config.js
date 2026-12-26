const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

const WEB_PREVIEW_MOCKS = {
  "@react-native-firebase/app": path.resolve(
    __dirname,
    "scripts/ui-preview-web/mocks/firebaseApp.js",
  ),
  "@react-native-firebase/app-check": path.resolve(
    __dirname,
    "scripts/ui-preview-web/mocks/firebaseAppCheck.js",
  ),
  "@react-native-firebase/auth": path.resolve(
    __dirname,
    "scripts/ui-preview-web/mocks/firebaseAuth.js",
  ),
  "@react-native-firebase/firestore": path.resolve(
    __dirname,
    "scripts/ui-preview-web/mocks/firebaseFirestore.js",
  ),
  "expo-file-system": path.resolve(
    __dirname,
    "scripts/ui-preview-web/mocks/fileSystem.js",
  ),
  "expo-apple-authentication": path.resolve(
    __dirname,
    "scripts/ui-preview-web/mocks/appleAuth.js",
  ),
  "expo-camera": path.resolve(
    __dirname,
    "scripts/ui-preview-web/mocks/emptyModule.js",
  ),
  "expo-iap": path.resolve(
    __dirname,
    "scripts/ui-preview-web/mocks/emptyModule.js",
  ),
};

const defaultResolveRequest = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  // iOS / Android のネイティブビルドには一切影響させない。
  // Web プレビュー（UI見た目確認専用）のときだけネイティブ境界をモックへ差し替える。
  if (
    platform === "web" &&
    (moduleName === "react-native-web/dist/exports/Alert" ||
      moduleName === "react-native-web/dist/exports/Alert/index" ||
      moduleName === "react-native-web/dist/exports/Alert/index.js" ||
      moduleName === "react-native-web/dist/cjs/exports/Alert" ||
      (moduleName === "./exports/Alert" &&
        context.originModulePath.includes("react-native-web")))
  ) {
    return {
      filePath: path.resolve(__dirname, "scripts/ui-preview-web/mocks/alert.js"),
      type: "sourceFile",
    };
  }
  if (platform === "web" && Object.prototype.hasOwnProperty.call(WEB_PREVIEW_MOCKS, moduleName)) {
    return {
      filePath: WEB_PREVIEW_MOCKS[moduleName],
      type: "sourceFile",
    };
  }
  if (defaultResolveRequest) {
    return defaultResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
