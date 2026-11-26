// Windows: ninja fails on paths over 260 chars, so keep the app's native build folder at the drive root.
const { withAppBuildGradle } = require('expo/config-plugins')

module.exports = (config) =>
  withAppBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes('buildStagingDirectory')) {
      c.modResults.contents = c.modResults.contents.replace(
        /^android \{/m,
        'android {\n    externalNativeBuild { cmake { buildStagingDirectory = new File(rootDir.toPath().root.toFile(), "vbt-cxx") } }\n    defaultConfig { externalNativeBuild { cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=250" } } }',
      )
    }
    return c
  })
