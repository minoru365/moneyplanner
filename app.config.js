module.exports = ({ config }) => {
  const watch = process.env.NANBO_WATCH === "1";
  const plugins = [
    ...(config.plugins ?? []),
    "expo-iap",
    "./plugins/withRNFirebaseStaticFramework",
    ...(watch ? ["./plugins/withNanboWatch"] : []),
  ];

  return {
    ...config,
    plugins,
    ...(watch && {
      extra: {
        ...config.extra,
        eas: {
          ...config.extra?.eas,
          build: {
            experimental: {
              ios: {
                appExtensions: [
                  {
                    targetName: "NanboWatch",
                    bundleIdentifier: config.ios.bundleIdentifier + ".watchkitapp",
                  },
                  {
                    targetName: "NanboWatchWidget",
                    bundleIdentifier: config.ios.bundleIdentifier + ".watchkitapp.widget",
                  },
                ],
              },
            },
          },
        },
      },
    }),
    ios: {
      ...config.ios,
      googleServicesFile:
        process.env.GOOGLE_SERVICE_INFO_PLIST ?? config.ios?.googleServicesFile,
    },
  };
};
