const { test } = require("node:test");
const assert = require("node:assert/strict");
const xcode = require("xcode");
const withNanboWatch = require("../plugins/withNanboWatch");
const { configure, alternativeAppNames, watchInfoPlist, widgetInfoPlist } = withNanboWatch;

test("production and watchflight profiles declare Watch companion signing targets while default stays opt-in", () => {
  const { build } = require("../eas.json");
  const config = require("../app.config");
  const input = { config: require("../app.json").expo };
  const previous = process.env.NANBO_WATCH;
  try {
    delete process.env.NANBO_WATCH;
    const phone = config(input);
    assert.equal(phone.extra.eas.build?.experimental?.ios?.appExtensions, undefined);
    assert.equal(build.production.env.NANBO_WATCH, "1");
    assert.equal(build.watchflight.extends, "production");
    assert.equal(build.watchflight.environment, "production");
    process.env.NANBO_WATCH = build.production.env.NANBO_WATCH;
    const watch = config(input);
    assert.equal(watch.extra.eas.projectId, phone.extra.eas.projectId);
    assert.deepEqual(watch.extra.eas.build.experimental.ios.appExtensions, [
      {
        targetName: "NanboWatch",
        bundleIdentifier: phone.ios.bundleIdentifier + ".watchkitapp",
      },
      {
        targetName: "NanboWatchWidget",
        bundleIdentifier: phone.ios.bundleIdentifier + ".watchkitapp.widget",
      },
    ]);
    assert.ok(watch.plugins.includes("./plugins/withNanboWatch"));
  } finally {
    if (previous === undefined) delete process.env.NANBO_WATCH;
    else process.env.NANBO_WATCH = previous;
  }
});

test("Watch persists locally before dispatch, without retaining speech", () => {
  const source = require("node:fs").readFileSync("native/watch/NanboWatch.swift", "utf8");
  assert.match(source, /\.atomic, \.completeFileProtection/);
  assert.match(source, /try persist\(next\)\s+publish\(\)/);
  assert.match(source, /updateApplicationContext/);
  assert.match(source, /pending\.filter.*review.*prefix\(20\)/);
  // Rows from another binding may belong to someone else: show a count only, delete in bulk.
  const previousSection = source.split('Section("以前の記録")')[1].split('Button("再送")')[0];
  assert.doesNotMatch(previousSection, /選び直す|repick|queueRow|rowLabel|amount|ForEach/);
  assert.match(previousSection, /store\.deletePrevious\(\)/);
  assert.match(previousSection, /confirmationDialog/);
  const purge = source.split("func deletePrevious()")[1].split("func delete(token")[0];
  assert.match(purge, /\$0\.key != current/);
  // Judgements on an older revision (a stale queue) never re-flag or drop a re-picked row.
  assert.match(source, /rev = min\(\(entry\.rev \?\? 0\) \+ 1, revMax\)/);
  assert.match(source, /let ack = Set\(incoming\.acked\.filter\(sameRev\)\)/);
  assert.match(source, /incoming\.review\)\.filter\(sameRev\)/);
  // Re-picking keeps the same ID, is refused for conflicts, and stale contexts don't re-flag it.
  assert.match(source, /token = entry\.token/);
  assert.match(source, /reason\(entry\.token\) != "conflict"/);
  assert.match(source, /let fresh = incoming != state\.catalog/);
  // Fields added after release must stay optional so older saved files still decode.
  assert.match(source, /var reasons: \[String: String\]\?/);
  assert.match(source.split("struct Entry: Codable")[1].split("var id")[0], /let newStoreName: String\?/);
  assert.match(source, /storeNameMax = 40/);
  assert.match(source, /TextFieldLink/);
  assert.match(source, /\.swipeActions\(/);
  assert.match(source, /func delete\(token: String\)/);
  // sendMessage is only for the live AI suggestion. The outbox stays on applicationContext.
  assert.equal(source.match(/sendMessage\(/g).length, 1);
  const suggest = source.split("func suggest(")[1].split("func refresh()")[0];
  assert.match(suggest, /sendMessage\(\["classify": text, "scope": scope\]/);
  assert.doesNotMatch(suggest, /persist|pending|publish|updateApplicationContext/);
  const outbox = source.split("func publish()")[1].split("func suggest(")[0];
  assert.doesNotMatch(outbox, /sendMessage/);
  assert.doesNotMatch(source.split("struct Entry: Codable")[1].split("}")[0], /text|speech|audio/);
});

test("iPhone answers AI suggestions only for the current signed-in scope, without writing", () => {
  const bridge = require("node:fs").readFileSync("native/watch/NanboWatchBridge.m", "utf8");
  const handler = bridge.split("didReceiveMessage:")[1].split("RCT_EXPORT_METHOD")[0];
  assert.match(handler, /!self\.listening \|\| self\.revokePending \|\| !self\.catalog/);
  assert.doesNotMatch(handler, /updateApplicationContext|sendEventWithName|NSLog/);
  assert.match(bridge.split("RCT_EXPORT_METHOD(revoke)")[1].split("RCT_EXPORT_METHOD")[0], /self\.catalog = nil/);
  const ai = require("node:fs").readFileSync("native/watch/NanboWatchAI.swift", "utf8");
  assert.match(ai, /@objc\(NanboWatchAI\)/);
  assert.match(ai, /@objc\(classifyText:scope:catalog:reply:\)/);
  assert.match(ai, /decoded\.scope == scope/);
  assert.match(ai, /if #available\(iOS 26\.0, \*\)/);
  assert.doesNotMatch(ai, /URLSession|print\(|NSLog|os_log|Logger|write\(to/);
  // 名前で選ばせ、店舗はAIで推測しない。上限はWatchへ送るマスタの上限と揃える。
  assert.doesNotMatch(ai, /storeId|"c\\\(/);
  assert.match(ai, /GenerationOptions\(sampling: \.greedy\)/);
  assert.match(ai, /maxCategories = 50/);
  assert.match(ai, /maxBreakdowns = 150/);
  const watch = require("node:fs").readFileSync("native/watch/NanboWatch.swift", "utf8");
  const merge = watch.split("func applySuggestion(")[1].split("func storeLabel(")[0];
  assert.doesNotMatch(merge, /storeId|next\.store/);
  assert.match(watch, /touched = draft\?\.literal \?\? \[\]/);
});

test("amount keypad uses GeometryReader without ScrollView and confirm rows scale to every Watch size", () => {
  const watch = require("node:fs").readFileSync("native/watch/NanboWatch.swift", "utf8");
  const pad = watch.split("struct AmountPad: View")[1].split("struct ManualFlow")[0];
  assert.doesNotMatch(pad, /minHeight: 26\)/);
  assert.match(pad, /GeometryReader/);
  assert.match(pad, /\.ignoresSafeArea\(edges: \.bottom\)/);
  assert.match(pad, /\.buttonStyle\(PadKey\(height:/);
  assert.doesNotMatch(watch, /ScrollView\s*\{\s*AmountPad/);
  assert.match(watch, /minHeight: ScreenFit\.row, maxHeight: ScreenFit\.row/);
  assert.match(watch, /WKInterfaceDevice\.current\(\)\.screenBounds\.height/);
  const confirm = watch.split("private func confirm(")[1].split("private var queue")[0];
  assert.equal(confirm.match(/\.buttonStyle\(CompactRow\(/g).length, 5);
});

test("Siri opens the Watch confirm screen without persisting speech, and home focuses on manual + Siri tip", async () => {
  const watch = require("node:fs").readFileSync("native/watch/NanboWatch.swift", "utf8");
  assert.match(watch, /import AppIntents/);
  // AppIntent / AppShortcutsProvider はメタデータ抽出のため private にしない。
  assert.match(watch, /^struct RecordExpenseIntent: AppIntent/m);
  assert.match(watch, /^struct NanboWatchShortcuts: AppShortcutsProvider/m);
  assert.match(watch, /static var openAppWhenRun: Bool = true/);
  assert.match(watch, /requestValueDialog: IntentDialog\("何にいくら使いましたか？"\)/);
  assert.match(watch, /\\\(.applicationName\)で家計簿/);
  assert.match(watch, /\\\(.applicationName\)で記録/);
  // Siri 実行で直接保存せず、メモリ上の受け渡しから確認画面へ進み、背景移行や世帯切替で消去する。
  const intent = watch.split("struct RecordExpenseIntent: AppIntent")[1].split("struct NanboWatchShortcuts")[0];
  assert.doesNotMatch(intent, /save\(|persist\(|publish\(|UserDefaults|print\(|NSLog|Logger/);
  assert.match(watch, /store\.clearSiriInput\(\)/);
  // ホームからキーボード起動の音声入力を外し、手入力と非ボタンの Siri テキストヒントにする。
  const home = watch.split("private func home(")[1].split("private func confirm(")[0];
  assert.doesNotMatch(home, /TextFieldLink|音声で記録/);
  assert.match(home, /Image\("NanboMark"\)/);
  assert.match(home, /Label\("手入力"/);
  assert.match(home, /Siriに「なんぼで家計簿」/);
  assert.match(home, /\.allowsHitTesting\(false\)/);
  // Siri 用の代替名は上限3件以内で、iOS と watchOS の Info.plist に同じ内容を入れる。
  assert.ok(alternativeAppNames.length >= 1 && alternativeAppNames.length <= 3);
  const plist = watchInfoPlist();
  assert.match(plist, /<key>CFBundleDevelopmentRegion<\/key>\s*<string>ja<\/string>/);
  assert.match(plist, /<key>INAlternativeAppNames<\/key>/);
  for (const item of alternativeAppNames) {
    assert.ok(plist.includes(`<string>${item.INAlternativeAppName}</string>`));
  }
  const configured = withNanboWatch({ name: "NANBO", slug: "moneyplanner", ios: {} });
  const infoMod = await configured.mods.ios.infoPlist({ modResults: {}, modRequest: {} });
  assert.deepEqual(infoMod.modResults.INAlternativeAppNames, alternativeAppNames);

  // iPhone側 Siri も iOS 16+ ガード付き・非永続・非ログ・確認画面前提で実装されていること。
  const phoneSiri = require("node:fs").readFileSync("native/watch/NanboPhoneSiri.swift", "utf8");
  assert.match(phoneSiri, /@objc\(NanboPhoneSiri\)/);
  assert.match(phoneSiri, /@available\(iOS 16\.0, \*\)\r?\nstruct RecordExpensePhoneIntent: AppIntent/);
  assert.match(phoneSiri, /@available\(iOS 16\.0, \*\)\r?\nstruct NanboPhoneShortcuts: AppShortcutsProvider/);
  assert.match(phoneSiri, /static var openAppWhenRun: Bool = true/);
  assert.match(phoneSiri, /requestValueDialog: IntentDialog\("何にいくら使いましたか？"\)/);
  assert.match(phoneSiri, /\\\(.applicationName\)で記録/);
  assert.doesNotMatch(phoneSiri, /UserDefaults|FileManager|write\(to|print\(|NSLog|os_log|Logger/);
  const siriBridge = require("node:fs").readFileSync("native/watch/NanboSiriBridge.m", "utf8");
  assert.match(siriBridge, /@implementation NanboSiriBridge/);
  assert.match(siriBridge, /RCT_EXPORT_METHOD\(consumePendingInput:/);
  assert.match(siriBridge, /RCT_EXPORT_METHOD\(clearPendingInput\)/);
  assert.match(siriBridge, /RCT_EXPORT_METHOD\(classifyInput:/);
  assert.doesNotMatch(siriBridge, /NSLog|WCSession|updateApplicationContext/);

  // Watch WidgetKit コンプリケーションが watchOS 10+ 仕様・非保存・アプリアイコン統一・4ファミリー対応であること。
  const widget = require("node:fs").readFileSync("native/watch/NanboWatchWidget.swift", "utf8");
  assert.match(widget, /import WidgetKit/);
  assert.match(widget, /Image\("NanboMark"\)/);
  assert.match(widget, /widgetRenderingMode/);
  assert.match(widget, /\.containerBackground\(for: \.widget\)/);
  assert.match(widget, /\.accessoryCircular/);
  assert.match(widget, /\.accessoryCorner/);
  assert.match(widget, /\.accessoryInline/);
  assert.match(widget, /\.accessoryRectangular/);
  assert.doesNotMatch(widget, /UserDefaults|FileManager|URLSession|print\(|NSLog|Logger/);
  const markPng = require("node:fs").readFileSync("assets/images/watch-mark.png");
  assert.ok(markPng.readUInt32BE(16) <= 120 && markPng.readUInt32BE(20) <= 120);
  const wPlist = widgetInfoPlist();
  assert.match(wPlist, /<key>NSExtensionPointIdentifier<\/key>\s*<string>com\.apple\.widgetkit-extension<\/string>/);
});

test("Watch configuration is opt-in and creates one embedded, separate watchOS app", () => {
  const config = require("../app.config");
  const app = { config: { ios: {}, plugins: [] } };
  const previous = process.env.NANBO_WATCH;
  try {
    delete process.env.NANBO_WATCH;
    assert.ok(!config(app).plugins.includes("./plugins/withNanboWatch"));
    process.env.NANBO_WATCH = "1";
    assert.ok(config(app).plugins.includes("./plugins/withNanboWatch"));
  } finally {
    if (previous === undefined) delete process.env.NANBO_WATCH;
    else process.env.NANBO_WATCH = previous;
  }
  // In-memory PBX fixture only. Never write into node_modules.
  const project = xcode.project("node_modules/@react-native-firebase/app/ios/RNFBApp.xcodeproj/project.pbxproj");
  project.parseSync();
  const host = project.getFirstTarget().firstTarget;
  const count = project.getFirstProject().firstProject.targets.length;
  configure(project, "org.example.phone", "1.2.3", "42");
  configure(project, "org.example.phone", "1.2.3", "42");
  assert.equal(project.getFirstProject().firstProject.targets.length, count + 2);
  const objects = project.hash.project.objects;
  const watch = Object.values(objects.PBXNativeTarget).find(t => t.name === '"NanboWatch"');
  const widget = Object.values(objects.PBXNativeTarget).find(t => t.name === '"NanboWatchWidget"');
  assert.ok(watch && widget);
  assert.equal(watch.productType, '"com.apple.product-type.application"');
  assert.equal(widget.productType, '"com.apple.product-type.app-extension"');
  const watchKey = Object.keys(objects.PBXNativeTarget).find(k => objects.PBXNativeTarget[k] === watch);
  const widgetKey = Object.keys(objects.PBXNativeTarget).find(k => objects.PBXNativeTarget[k] === widget);
  assert.ok(host.dependencies.some(d => objects.PBXTargetDependency[d.value].target === watchKey));
  assert.ok(!host.dependencies.some(d => objects.PBXTargetDependency[d.value].target === widgetKey));
  assert.ok(watch.dependencies.some(d => objects.PBXTargetDependency[d.value].target === widgetKey));
  const embed = host.buildPhases.find(p => p.comment === "Embed Watch Content");
  const phase = objects.PBXCopyFilesBuildPhase[embed.value];
  assert.equal(objects.PBXBuildFile[phase.files[0].value].fileRef, watch.productReference);
  assert.equal(String(phase.dstSubfolderSpec), "16");
  const embedWidget = watch.buildPhases.find(p => p.comment === "Embed App Extensions");
  assert.ok(embedWidget);
  const widgetPhase = objects.PBXCopyFilesBuildPhase[embedWidget.value];
  assert.equal(objects.PBXBuildFile[widgetPhase.files[0].value].fileRef, widget.productReference);
  assert.equal(String(widgetPhase.dstSubfolderSpec), "13");
  for (const target of [host, watch, widget]) {
    const sources = objects.PBXSourcesBuildPhase[target.buildPhases.find(p => p.comment === "Sources").value];
    const paths = sources.files.map(f => objects.PBXFileReference[objects.PBXBuildFile[f.value].fileRef].path);
    assert.equal(paths.some(p => p.includes("NanboWatch.swift")), target === watch);
    assert.equal(paths.some(p => p.includes("NanboWatchWidget.swift")), target === widget);
    assert.equal(paths.some(p => p.includes("NanboWatchBridge.m")), target === host);
    assert.equal(paths.some(p => p.includes("NanboWatchAI.swift")), target === host);
    assert.equal(paths.some(p => p.includes("NanboPhoneSiri.swift")), target === host);
    assert.equal(paths.some(p => p.includes("NanboSiriBridge.m")), target === host);
  }
  const widgetConfigs = objects.XCConfigurationList[widget.buildConfigurationList].buildConfigurations;
  for (const { value } of widgetConfigs) {
    const settings = objects.XCBuildConfiguration[value].buildSettings;
    assert.equal(settings.SKIP_INSTALL, "YES");
    assert.equal(settings.APPLICATION_EXTENSION_API_ONLY, "YES");
    assert.equal(settings.INFOPLIST_FILE, '"NanboWatchWidget/Info.plist"');
  }
  // FoundationModels (iOS 26+) and AppIntents (iOS 16+): weak-link so older iPhones still launch.
  const hostConfigs = objects.XCConfigurationList[host.buildConfigurationList].buildConfigurations;
  for (const { value } of hostConfigs) {
    const flags = [].concat(objects.XCBuildConfiguration[value].buildSettings.OTHER_LDFLAGS);
    for (const framework of ["FoundationModels", "AppIntents"]) {
      const matches = flags.filter((f, i) => f === '"-weak_framework"' && flags[i + 1] === framework);
      assert.equal(matches.length, 1);
    }
  }
  const output = project.writeSync();
  assert.doesNotMatch(output, /NanboWatch.*= undefined;/);
  assert.match(output, /org\.example\.phone\.watchkitapp/);
  assert.match(output, /WKCompanionAppBundleIdentifier = "?org\.example\.phone/);
  assert.match(output, /WATCHOS_DEPLOYMENT_TARGET = 10.0/);
  assert.match(output, /GENERATE_INFOPLIST_FILE = YES/);
  assert.match(output, /INFOPLIST_FILE = "NanboWatch\/Info\.plist"/);
  assert.match(output, /developmentRegion = ja;/);
  assert.ok(project.getFirstProject().firstProject.knownRegions.includes("ja"));
  const watchResources = objects.PBXResourcesBuildPhase[watch.buildPhases.find(p => p.comment === "Resources").value];
  const resourcePaths = watchResources.files.map(f => objects.PBXFileReference[objects.PBXBuildFile[f.value].fileRef].path);
  assert.ok(!resourcePaths.some(p => p.includes("Info.plist")));
  const widgetResources = objects.PBXResourcesBuildPhase[widget.buildPhases.find(p => p.comment === "Resources").value];
  const widgetResourcePaths = widgetResources.files.map(f => objects.PBXFileReference[objects.PBXBuildFile[f.value].fileRef].path);
  assert.ok(widgetResourcePaths.some(p => p.includes("Assets.xcassets")));
  assert.ok(!widgetResourcePaths.some(p => p.includes("Info.plist")));
  require("xcode/lib/parser/pbxproj").parse(output);
});
