import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  // 3D weighs more than the rest of the website together. Only src/three may use it, and pages load that folder with next/dynamic.
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/three/**", "src/app/design-system/scenes/**"],
    rules: { "no-restricted-imports": ["error", { patterns: [{ regex: "^(three|@react-three)(/|$)", message: "Use Three.js only in src/three." }, { regex: "^@/three/(?!journey-pose$)", message: "Load scenes with next/dynamic." }] }] },
  },
  globalIgnores([".next/**", "next-env.d.ts", "src/lib/api/schema.d.ts"]),
]);
