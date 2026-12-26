const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const path = require('node:path');
const { test } = require('node:test');

const fromPackage = (name) => createRequire(require.resolve(name + '/package.json'));

test('Metro reads PNG buffers through its patched image parser', () => {
  const metroRoot = path.dirname(require.resolve('metro/package.json'));
  const { getAssetSize } = require(path.join(metroRoot, 'src/Assets.js'));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aTHsAAAAASUVORK5CYII=', 'base64');
  assert.deepEqual(getAssetSize('png', png, 'fixture.png'), { width: 1, height: 1 });
  assert.throws(() => getAssetSize('png', Buffer.alloc(0), 'empty.png'));
  assert.equal(getAssetSize('txt', Buffer.from('text'), 'fixture.txt'), null);
});

test('Expo Metro PostCSS override retains parsing and transformation APIs', async () => {
  const postcss = fromPackage('@expo/metro-config')('postcss');
  const result = await postcss([{
    postcssPlugin: 'compatibility-fixture',
    Declaration(decl) { if (decl.prop === 'color') decl.value = 'blue'; },
  }]).process('.fixture { color: red }', { from: undefined, map: false });
  assert.match(result.css, /color: blue/);
  assert.equal(postcss.parse(result.css).first.selector, '.fixture');
});

test('Expo Router no longer depends on legacy query-string / decode-uri-component', () => {
  const routerRequire = fromPackage('expo-router');
  assert.throws(() => routerRequire.resolve('query-string'), { code: 'MODULE_NOT_FOUND' });
});

test('Firestore gRPC override retains credentials and metadata APIs', () => {
  const grpc = fromPackage('@firebase/firestore')('@grpc/grpc-js');
  assert.ok(grpc.credentials.createInsecure());
  const metadata = new grpc.Metadata();
  metadata.set('x-compatibility-test', 'ok');
  assert.deepEqual(metadata.get('x-compatibility-test'), ['ok']);
});

test('PubSub telemetry override supports W3C context propagation', () => {
  const pubsubRequire = fromPackage('@google-cloud/pubsub');
  const { W3CTraceContextPropagator } = pubsubRequire('@opentelemetry/core');
  const api = pubsubRequire('@opentelemetry/api');
  const propagator = new W3CTraceContextPropagator();
  const carrier = { traceparent: '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01' };
  const context = propagator.extract(api.ROOT_CONTEXT, carrier, api.defaultTextMapGetter);
  assert.equal(api.trace.getSpanContext(context).traceId, '0af7651916cd43dd8448eb211c80319c');
  const output = {};
  propagator.inject(context, output, api.defaultTextMapSetter);
  assert.equal(output.traceparent, carrier.traceparent);
});

test('Gaxios UUID override keeps the v4 CommonJS API', () => {
  const { v4, validate } = fromPackage('gaxios')('uuid');
  const first = v4();
  assert.ok(validate(first));
  assert.notEqual(first, v4());
});

test('Express query parser rejects prototype keys and retains arrays', () => {
  const qs = fromPackage('express')('qs');
  const result = qs.parse('tags[]=one&tags[]=two&__proto__[polluted]=yes');
  assert.deepEqual(result.tags, ['one', 'two']);
  assert.equal({}.polluted, undefined);
});

test('Metro bundles disk PNG assets and density variants without path decoding errors', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const metroRoot = path.dirname(require.resolve('metro/package.json'));
  const { getAssetData } = require(path.join(metroRoot, 'src/Assets.js'));
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'metro-asset-compat-'));
  const file = path.join(directory, 'fixture.png');
  const retinaFile = path.join(directory, 'fixture@2x.png');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aTHsAAAAASUVORK5CYII=', 'base64');
  try {
    fs.writeFileSync(file, png);
    fs.writeFileSync(retinaFile, png);
    const asset = await getAssetData(file, 'fixture.png', [], 'ios', '/assets');
    assert.equal(asset.width, 1);
    assert.equal(asset.height, 1);
    assert.deepEqual(asset.scales, [1, 2]);
    assert.deepEqual(asset.files, [file, retinaFile]);
    assert.equal(asset.__packager_asset, true);
  } finally {
    for (const fixture of [file, retinaFile]) {
      if (fs.existsSync(fixture)) fs.unlinkSync(fixture);
    }
    fs.rmdirSync(directory);
  }
});

test('Tar override supports CommonJS archive creation and extraction', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const tar = fromPackage('firebase-tools')('tar');
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tar-compat-'));
  const srcDir = path.join(workDir, 'src');
  const outDir = path.join(workDir, 'out');
  const archive = path.join(workDir, 'fixture.tgz');
  fs.mkdirSync(srcDir);
  fs.mkdirSync(outDir);
  fs.writeFileSync(path.join(srcDir, 'hello.txt'), 'ok', 'utf8');
  try {
    await tar.c({ gzip: true, file: archive, cwd: srcDir }, ['hello.txt']);
    await tar.x({ file: archive, cwd: outDir });
    assert.equal(fs.readFileSync(path.join(outDir, 'hello.txt'), 'utf8'), 'ok');

    const expoCliPkg = require(fromPackage('expo').resolve('@expo/cli/package.json'));
    assert.equal(expoCliPkg.dependencies?.tar, undefined);
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});
