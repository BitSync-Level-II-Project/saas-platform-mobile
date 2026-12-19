const { withAppBuildGradle, withDangerousMod, withProjectBuildGradle } = require('expo/config-plugins');
const fs = require('node:fs/promises');
const path = require('node:path');

// Keep native builds reproducible after an Android prebuild.
module.exports = function withWorkerAndroid(config) {
  withProjectBuildGradle(config, mod => {
    const gradle = mod.modResults;
    const script = 'apply from: "../plugins/windows-cmake.gradle"';
    const anchor = 'apply plugin: "expo-root-project"';
    if (gradle.contents.includes(script)) return mod;
    if (gradle.language !== 'groovy' || !gradle.contents.includes(anchor)) {
      throw new Error('Check the Android root Gradle template before regenerating.');
    }
    gradle.contents = gradle.contents.replace(anchor, `${script}\n${anchor}`);
    return mod;
  });
  withAppBuildGradle(config, mod => {
    const gradle = mod.modResults;
    if (gradle.contents.includes('applicationIdSuffix ".demo"')) return mod;
    const signing = /    signingConfigs \{\s+debug \{\s+storeFile file\('debug.keystore'\)[^}]+\}\s+\}/;
    if (gradle.language !== 'groovy' || !signing.test(gradle.contents)) {
      throw new Error('Check the Android template signing configuration before regenerating.');
    }
    // Use the Android plugin's per-developer debug key for internal APKs.
    gradle.contents = gradle.contents.replace(signing, '').trimEnd() + `

android.buildTypes {
    demo {
        initWith release
        applicationIdSuffix ".demo"
        matchingFallbacks = ['release']
        debuggable false
    }
}
`;
    return mod;
  });
  return withDangerousMod(config, ['android', async mod => {
    const dir = path.join(mod.modRequest.platformProjectRoot, 'app/src/demo/res/values');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'strings.xml'),
      '<resources>\n    <string name="app_name">SiteTrace Worker Demo</string>\n</resources>\n');
    return mod;
  }]);
};
