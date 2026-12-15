[package]
name = "imageoverlaytool"
edition = "v0.13.3"
version = "0.1.0"

[dependencies]
ael = { path = ".gen/ael" }
packs = { path = ".gen/packs" }

[ael]
ignore = [
    "assets/assets.d.ts",
    "src/renderer/env.d.ts",
    "electron.vite.config.ts",
    "playwright.config.ts",
    "tailwind.config.js",
    "vitest.config.mts",
    "vitest.unit.config.mts",
    "vitest.integration.config.mts",
    "vitest.bench.config.mts",
    "e2e/**",
    "eslint/**",
    "scripts/**",
]
