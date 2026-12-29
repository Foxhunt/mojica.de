import nextConfig from "eslint-config-next";

const config = [
  {
    ignores: [".next/**", "out/**", "build/**", "next-env.d.ts", "payload-types.ts"],
  },
  ...nextConfig,
];

export default config;
