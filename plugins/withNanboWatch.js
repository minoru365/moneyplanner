const fs = require("node:fs");
const path = require("node:path");
const { withInfoPlist, withXcodeProject } = require("expo/config-plugins");

const name = "NanboWatch";
const widgetName = "NanboWatchWidget";
// Siri が日本語で「なんぼ」「NANBO」と認識できるよう、iOS と watchOS の両方に同じ代替名（上限3件）を設定する。
const alternativeAppNames = [
  { INAlternativeAppName: "なんぼ", INAlternativeAppNamePronunciationHint: "なんぼ" },
  { INAlternativeAppName: "ナンボ", INAlternativeAppNamePronunciationHint: "なんぼ" },
  { INAlternativeAppName: "NANBO", INAlternativeAppNamePronunciationHint: "なんぼ" },
];

function watchInfoPlist() {
  const entries = alternativeAppNames.map(item => [
    "    <dict>",
    "      <key>INAlternativeAppName</key>",
    `      <string>${item.INAlternativeAppName}</string>`,
    "      <key>INAlternativeAppNamePronunciationHint</key>",
    `      <string>${item.INAlternativeAppNamePronunciationHint}</string>`,
    "    </dict>",
  ].join("\n")).join("\n");
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    "<dict>",
    "  <key>CFBundleDevelopmentRegion</key>",
    "  <string>ja</string>",
    "  <key>CFBundleLocalizations</key>",
    "  <array>",
    "    <string>ja</string>",
    "  </array>",
    "  <key>INAlternativeAppNames</key>",
    "  <array>",
    entries,
    "  </array>",
    "</dict>",
    "</plist>",
    "",
  ].join("\n");
}

function widgetInfoPlist() {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    "<dict>",
    "  <key>CFBundleDevelopmentRegion</key>",
    "  <string>ja</string>",
    "  <key>CFBundleLocalizations</key>",
    "  <array>",
    "    <string>ja</string>",
    "  </array>",
    "  <key>NSExtension</key>",
    "  <dict>",
    "    <key>NSExtensionPointIdentifier</key>",
    "    <string>com.apple.widgetkit-extension</string>",
    "  </dict>",
    "</dict>",
    "</plist>",
    "",
  ].join("\n");
}

function configure(project, bundle, version, build) {
  const objects = project.hash.project.objects;
  if (Object.values(objects.PBXNativeTarget).some(t => t.name === '"NanboWatch"')) return;
  const host = project.getFirstTarget();
  const rootProject = project.getFirstProject().firstProject;
  const root = rootProject.mainGroup;
  // 日本語の AppShortcut フレーズが日本語 Siri 向けに抽出されるよう、開発言語に ja を設定する。
  rootProject.developmentRegion = "ja";
  const regions = Array.isArray(rootProject.knownRegions) ? rootProject.knownRegions : ["Base"];
  if (!regions.includes("ja")) rootProject.knownRegions = ["ja", ...regions];
  const originalRefs = new Set(Object.keys(objects.PBXFileReference));
  objects.PBXTargetDependency ??= {};
  objects.PBXContainerItemProxy ??= {};
  const target = project.addTarget(name, "watch2_app", name, bundle + ".watchkitapp");
  // Watch アプリ本体が watch2_app の間に WidgetKit 拡張を追加すると、NanboWatch 配下の PlugIns へ自動埋め込みされる。
  const widgetTarget = project.addTarget(
    widgetName,
    "watch2_extension",
    widgetName,
    bundle + ".watchkitapp.widget",
  );
  // Use the single-target SwiftUI app product, retaining the watch embed phase.
  const app = objects.PBXNativeTarget[target.uuid];
  app.productType = '"com.apple.product-type.application"';
  const widgetApp = objects.PBXNativeTarget[widgetTarget.uuid];
  widgetApp.productType = '"com.apple.product-type.app-extension"';
  const list = objects.XCConfigurationList[app.buildConfigurationList];
  for (const { value } of list.buildConfigurations) {
    const settings = objects.XCBuildConfiguration[value].buildSettings;
    Object.assign(settings, {
      SDKROOT: "watchos",
      SUPPORTED_PLATFORMS: '"watchos watchsimulator"',
      TARGETED_DEVICE_FAMILY: "4",
      WATCHOS_DEPLOYMENT_TARGET: "10.0",
      SWIFT_VERSION: "5.0",
      GENERATE_INFOPLIST_FILE: "YES",
      INFOPLIST_FILE: '"NanboWatch/Info.plist"',
      INFOPLIST_KEY_CFBundleDisplayName: "NANBO",
      INFOPLIST_KEY_WKApplication: "YES",
      INFOPLIST_KEY_WKCompanionAppBundleIdentifier: JSON.stringify(bundle),
      ASSETCATALOG_COMPILER_APPICON_NAME: "AppIcon",
      CURRENT_PROJECT_VERSION: build,
      MARKETING_VERSION: version,
      CODE_SIGN_STYLE: "Automatic",
    });
  }
  const widgetList = objects.XCConfigurationList[widgetApp.buildConfigurationList];
  for (const { value } of widgetList.buildConfigurations) {
    const settings = objects.XCBuildConfiguration[value].buildSettings;
    Object.assign(settings, {
      SDKROOT: "watchos",
      SUPPORTED_PLATFORMS: '"watchos watchsimulator"',
      TARGETED_DEVICE_FAMILY: "4",
      WATCHOS_DEPLOYMENT_TARGET: "10.0",
      SWIFT_VERSION: "5.0",
      GENERATE_INFOPLIST_FILE: "YES",
      INFOPLIST_FILE: '"NanboWatchWidget/Info.plist"',
      INFOPLIST_KEY_CFBundleDisplayName: "NANBO",
      INFOPLIST_KEY_NSHumanReadableCopyright: '""',
      APPLICATION_EXTENSION_API_ONLY: "YES",
      SKIP_INSTALL: "YES",
      CURRENT_PROJECT_VERSION: build,
      MARKETING_VERSION: version,
      CODE_SIGN_STYLE: "Automatic",
    });
  }
  project.addBuildPhase([], "PBXSourcesBuildPhase", "Sources", target.uuid);
  project.addBuildPhase([], "PBXFrameworksBuildPhase", "Frameworks", target.uuid);
  project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", target.uuid);
  project.addBuildPhase([], "PBXSourcesBuildPhase", "Sources", widgetTarget.uuid);
  project.addBuildPhase([], "PBXFrameworksBuildPhase", "Frameworks", widgetTarget.uuid);
  project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", widgetTarget.uuid);
  project.addSourceFile("NanboWatch/NanboWatch.swift", { target: target.uuid }, root);
  project.addSourceFile("NanboWatchWidget/NanboWatchWidget.swift", { target: widgetTarget.uuid }, root);
  project.addSourceFile("NanboWatch/NanboWatchBridge.m", { target: host.uuid }, root);
  project.addSourceFile("NanboWatch/NanboWatchAI.swift", { target: host.uuid }, root);
  project.addSourceFile("NanboWatch/NanboPhoneSiri.swift", { target: host.uuid }, root);
  project.addSourceFile("NanboWatch/NanboSiriBridge.m", { target: host.uuid }, root);
  // FoundationModels (iOS 26+) と AppIntents (iOS 16+) は古いiOSでも起動できるよう weak-link する。
  const hostList = objects.XCConfigurationList[host.firstTarget.buildConfigurationList];
  for (const { value } of hostList.buildConfigurations) {
    const settings = objects.XCBuildConfiguration[value].buildSettings;
    const flags = settings.OTHER_LDFLAGS === undefined ? ['"$(inherited)"']
      : [].concat(settings.OTHER_LDFLAGS);
    for (const framework of ["FoundationModels", "AppIntents"]) {
      const weak = flags.some((flag, i) => flag === '"-weak_framework"' && flags[i + 1] === framework);
      if (!weak) flags.push('"-weak_framework"', framework);
    }
    settings.OTHER_LDFLAGS = flags;
  }
  project.addResourceFile("NanboWatch/Assets.xcassets", { target: target.uuid }, root);
  project.addResourceFile("NanboWatchWidget/Assets.xcassets", { target: widgetTarget.uuid }, root);
  // xcode's default writer serializes absent file attributes as the literal "undefined".
  for (const [key, ref] of Object.entries(objects.PBXFileReference)) {
    if (originalRefs.has(key) || typeof ref !== "object") continue;
    for (const attr of Object.keys(ref)) {
      if (ref[attr] === undefined) delete ref[attr];
    }
  }
}

module.exports = config => {
  config = withInfoPlist(config, mod => {
    mod.modResults.INAlternativeAppNames = alternativeAppNames.map(item => ({ ...item }));
    return mod;
  });
  return withXcodeProject(config, mod => {
    const { projectRoot, platformProjectRoot } = mod.modRequest;
    const dir = path.join(platformProjectRoot, name);
    const widgetDir = path.join(platformProjectRoot, widgetName);
    const assets = path.join(dir, "Assets.xcassets");
    const icons = path.join(assets, "AppIcon.appiconset");
    const mark = path.join(assets, "NanboMark.imageset");
    const widgetAssets = path.join(widgetDir, "Assets.xcassets");
    const widgetMark = path.join(widgetAssets, "NanboMark.imageset");
    fs.mkdirSync(icons, { recursive: true });
    fs.mkdirSync(mark, { recursive: true });
    fs.mkdirSync(widgetMark, { recursive: true });
    for (const file of [
      "NanboWatch.swift",
      "NanboWatchBridge.m",
      "NanboWatchAI.swift",
      "NanboPhoneSiri.swift",
      "NanboSiriBridge.m",
    ]) {
      fs.copyFileSync(path.join(projectRoot, "native/watch", file), path.join(dir, file));
    }
    fs.copyFileSync(
      path.join(projectRoot, "native/watch/NanboWatchWidget.swift"),
      path.join(widgetDir, "NanboWatchWidget.swift"),
    );
    fs.writeFileSync(path.join(dir, "Info.plist"), watchInfoPlist(), "utf8");
    fs.writeFileSync(path.join(widgetDir, "Info.plist"), widgetInfoPlist(), "utf8");
    const info = { author: "xcode", version: 1 };
    const markSource = path.join(projectRoot, "assets/images/watch-mark.png");
    fs.copyFileSync(path.join(projectRoot, "assets/images/icon.png"), path.join(icons, "icon.png"));
    fs.copyFileSync(markSource, path.join(mark, "icon.png"));
    fs.copyFileSync(markSource, path.join(widgetMark, "icon.png"));
    fs.writeFileSync(path.join(assets, "Contents.json"), JSON.stringify({ info }));
    fs.writeFileSync(path.join(widgetAssets, "Contents.json"), JSON.stringify({ info }));
    fs.writeFileSync(path.join(icons, "Contents.json"), JSON.stringify({
      info, images: [{ filename: "icon.png", idiom: "universal", platform: "watchos", size: "1024x1024" }],
    }));
    const markJson = JSON.stringify({
      info, images: [{ filename: "icon.png", idiom: "universal", scale: "2x" }],
    });
    fs.writeFileSync(path.join(mark, "Contents.json"), markJson);
    fs.writeFileSync(path.join(widgetMark, "Contents.json"), markJson);
    configure(mod.modResults, mod.ios.bundleIdentifier, mod.version, mod.ios.buildNumber ?? "1");
    return mod;
  });
};
module.exports.configure = configure;
module.exports.alternativeAppNames = alternativeAppNames;
module.exports.watchInfoPlist = watchInfoPlist;
module.exports.widgetInfoPlist = widgetInfoPlist;
