const fs = require("node:fs");
const path = require("node:path");
const { withXcodeProject } = require("expo/config-plugins");

const name = "NanboWatch";

function configure(project, bundle, version, build) {
  const objects = project.hash.project.objects;
  if (Object.values(objects.PBXNativeTarget).some(t => t.name === '"NanboWatch"')) return;
  const host = project.getFirstTarget();
  const root = project.getFirstProject().firstProject.mainGroup;
  const originalRefs = new Set(Object.keys(objects.PBXFileReference));
  objects.PBXTargetDependency ??= {};
  objects.PBXContainerItemProxy ??= {};
  const target = project.addTarget(name, "watch2_app", name, bundle + ".watchkitapp");
  // Use the single-target SwiftUI app product, retaining the watch embed phase.
  const app = objects.PBXNativeTarget[target.uuid];
  app.productType = '"com.apple.product-type.application"';
  const list = objects.XCConfigurationList[app.buildConfigurationList];
  for (const { value } of list.buildConfigurations) {
    const settings = objects.XCBuildConfiguration[value].buildSettings;
    delete settings.INFOPLIST_FILE;
    Object.assign(settings, {
      SDKROOT: "watchos",
      SUPPORTED_PLATFORMS: '"watchos watchsimulator"',
      TARGETED_DEVICE_FAMILY: "4",
      WATCHOS_DEPLOYMENT_TARGET: "10.0",
      SWIFT_VERSION: "5.0",
      GENERATE_INFOPLIST_FILE: "YES",
      INFOPLIST_KEY_CFBundleDisplayName: "NANBO",
      INFOPLIST_KEY_WKApplication: "YES",
      INFOPLIST_KEY_WKCompanionAppBundleIdentifier: JSON.stringify(bundle),
      ASSETCATALOG_COMPILER_APPICON_NAME: "AppIcon",
      CURRENT_PROJECT_VERSION: build,
      MARKETING_VERSION: version,
      CODE_SIGN_STYLE: "Automatic",
    });
  }
  project.addBuildPhase([], "PBXSourcesBuildPhase", "Sources", target.uuid);
  project.addBuildPhase([], "PBXFrameworksBuildPhase", "Frameworks", target.uuid);
  project.addBuildPhase([], "PBXResourcesBuildPhase", "Resources", target.uuid);
  project.addSourceFile("NanboWatch/NanboWatch.swift", { target: target.uuid }, root);
  project.addSourceFile("NanboWatch/NanboWatchBridge.m", { target: host.uuid }, root);
  project.addSourceFile("NanboWatch/NanboWatchAI.swift", { target: host.uuid }, root);
  // Apple Intelligence is iOS 26+. Weak-link so older iPhones still launch.
  const hostList = objects.XCConfigurationList[host.firstTarget.buildConfigurationList];
  for (const { value } of hostList.buildConfigurations) {
    const settings = objects.XCBuildConfiguration[value].buildSettings;
    const flags = settings.OTHER_LDFLAGS === undefined ? ['"$(inherited)"']
      : [].concat(settings.OTHER_LDFLAGS);
    const weak = flags.some((flag, i) => flag === '"-weak_framework"' && flags[i + 1] === "FoundationModels");
    if (!weak) flags.push('"-weak_framework"', "FoundationModels");
    settings.OTHER_LDFLAGS = flags;
  }
  project.addResourceFile("NanboWatch/Assets.xcassets", { target: target.uuid }, root);
  // xcode's default writer serializes absent file attributes as the literal "undefined".
  for (const [key, ref] of Object.entries(objects.PBXFileReference)) {
    if (originalRefs.has(key) || typeof ref !== "object") continue;
    for (const attr of Object.keys(ref)) {
      if (ref[attr] === undefined) delete ref[attr];
    }
  }
}

module.exports = config => withXcodeProject(config, mod => {
  const { projectRoot, platformProjectRoot } = mod.modRequest;
  const dir = path.join(platformProjectRoot, name);
  const assets = path.join(dir, "Assets.xcassets");
  const icons = path.join(assets, "AppIcon.appiconset");
  fs.mkdirSync(icons, { recursive: true });
  for (const file of ["NanboWatch.swift", "NanboWatchBridge.m", "NanboWatchAI.swift"]) {
    fs.copyFileSync(path.join(projectRoot, "native/watch", file), path.join(dir, file));
  }
  const info = { author: "xcode", version: 1 };
  fs.copyFileSync(path.join(projectRoot, "assets/images/icon.png"), path.join(icons, "icon.png"));
  fs.writeFileSync(path.join(assets, "Contents.json"), JSON.stringify({ info }));
  fs.writeFileSync(path.join(icons, "Contents.json"), JSON.stringify({
    info, images: [{ filename: "icon.png", idiom: "universal", platform: "watchos", size: "1024x1024" }],
  }));
  configure(mod.modResults, mod.ios.bundleIdentifier, mod.version, mod.ios.buildNumber ?? "1");
  return mod;
});
module.exports.configure = configure;
