// Configura a assinatura release do APK Android no projeto gerado por `tauri android init`.
// Corre no CI depois do init: escreve src-tauri/gen/android/keystore.properties a partir do
// ambiente e injeta o signingConfig "release" em app/build.gradle.kts (padrão da doc do Tauri).
//
// Ambiente: ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD, ANDROID_KEYSTORE_PATH (ficheiro .jks/.keystore já no disco).
// Os valores nunca são impressos.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const gen = resolve('src-tauri/gen/android');
const gradle = resolve(gen, 'app/build.gradle.kts');
if (!existsSync(gradle)) fail(`não existe ${gradle} — correr "npm run tauri android init" primeiro`);

const alias = need('ANDROID_KEY_ALIAS');
const password = need('ANDROID_KEY_PASSWORD');
const storeFile = need('ANDROID_KEYSTORE_PATH');
if (!existsSync(storeFile)) fail('ANDROID_KEYSTORE_PATH não aponta para um ficheiro existente');

// keystore.properties — storeFile com barras normais; o Gradle aceita-as em qualquer SO.
writeFileSync(
  resolve(gen, 'keystore.properties'),
  `keyAlias=${alias}\npassword=${password}\nstoreFile=${storeFile.replace(/\\/g, '/')}\n`,
  'utf8',
);

let src = readFileSync(gradle, 'utf8');
if (src.includes('signingConfigs')) {
  console.log('build.gradle.kts já tem signingConfigs — nada a fazer');
  process.exit(0);
}

for (const imp of ['import java.util.Properties', 'import java.io.FileInputStream']) {
  if (!src.includes(imp)) src = `${imp}\n${src}`;
}

const signing = `    signingConfigs {
        create("release") {
            val keystorePropertiesFile = rootProject.file("keystore.properties")
            val keystoreProperties = Properties()
            if (keystorePropertiesFile.exists()) {
                keystoreProperties.load(FileInputStream(keystorePropertiesFile))
            }
            keyAlias = keystoreProperties["keyAlias"] as String
            keyPassword = keystoreProperties["password"] as String
            storeFile = file(keystoreProperties["storeFile"] as String)
            storePassword = keystoreProperties["password"] as String
        }
    }
`;

src = replaceOnce(src, /^(\s*)buildTypes\s*\{/m, (m) => `${signing}${m}`, 'buildTypes {');
src = replaceOnce(
  src,
  /getByName\("release"\)\s*\{/,
  (m) => `${m}\n            signingConfig = signingConfigs.getByName("release")`,
  'getByName("release") {',
);

writeFileSync(gradle, src, 'utf8');
console.log('assinatura release configurada em app/build.gradle.kts');

function need(name) {
  const v = process.env[name];
  if (!v) fail(`falta a variável ${name}`);
  return v;
}

function replaceOnce(text, re, fn, label) {
  const matches = text.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'));
  if (!matches || matches.length !== 1) fail(`esperava exatamente 1 ocorrência de "${label}", encontrei ${matches ? matches.length : 0}`);
  return text.replace(re, fn);
}

function fail(msg) {
  console.error(`android-signing: ${msg}`);
  process.exit(1);
}
