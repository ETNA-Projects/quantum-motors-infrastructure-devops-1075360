// This file sets a custom webpack configuration to use your Next.js app

/** @type {import('next').NextConfig} */
const { i18n } = require("./next-i18next.config");

const imageOrigins = [
  "http://localhost:3000",
  "http://localhost:30001",
  "http://localhost:30002",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:30001",
  "http://127.0.0.1:30002",
  "http://172.16.248.235:30001",
  "http://172.16.248.235:30002",
  "http://api.quantum.local",
  "http://preprod.api.quantum.local",
  process.env.NEXT_PUBLIC_API_URL,
].filter(Boolean);

const toRemotePattern = (origin) => {
  try {
    const url = new URL(origin);
    const pattern = {
      protocol: url.protocol.replace(":", ""),
      hostname: url.hostname,
      pathname: "/**",
    };
    // N'inclure le port que s'il est non vide (Next.js rejette une string vide).
    if (url.port) {
      pattern.port = url.port;
    }
    return pattern;
  } catch {
    return null;
  }
};

const imageRemotePatterns = Array.from(new Set(imageOrigins))
  .map(toRemotePattern)
  .filter(Boolean);

const nextConfig = {
  reactStrictMode: false,
  swcMinify: true,
  output: "standalone",
  i18n,
  webpack(config) {
    // Require lazy: ce plugin n'est utile qu'au build, pas au runtime du serveur.
    // En mode standalone, ça évite d'inclure stylelint-webpack-plugin dans l'image finale.
    const StylelintPlugin = require("stylelint-webpack-plugin");
    config.plugins.push(new StylelintPlugin());
    const fileLoaderRule = config.module.rules.find(
      (rule) => rule.test && rule.test.test(".svg")
    );
    fileLoaderRule.exclude = /\.svg$/;
    config.module.rules.push({
      test: /\.svg$/,
      use: [
        {
          loader: require.resolve("@svgr/webpack"),
          options: {
            svgoConfig: {
              plugins: [
                {
                  name: "removeViewBox",
                  active: false,
                },
              ],
            },
          },
        },
      ],
    });
    return config;
  },
  images: {
    remotePatterns: imageRemotePatterns,
  },
};

module.exports = nextConfig;
