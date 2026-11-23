import { resolve } from "node:path"
import solid from "@solidjs/vite-plugin"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig, loadEnv } from "vite"
import { oidcCallbackPathResolve } from "./src/configuration/oidcCallbackPathResolve.js"
import { oidcCallbackProxyContextResolve } from "./src/configuration/oidcCallbackProxyContextResolve.js"

const solidUiRoot = resolve(import.meta.dirname, "ui")
const dependenciesRoot = resolve(import.meta.dirname, "node_modules")

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, "")
  const apiPort = Number(env.PORT ?? 6001)
  const uiPort = Number(env.UI_PORT ?? 6000)
  const oidcCallbackPath = oidcCallbackPathResolve(env)

  return {
    plugins: [solid(), tailwindcss()],
    resolve: {
      dedupe: ["solid-js", "@solidjs/web"],
      alias: [
        { find: "#ui", replacement: solidUiRoot },
        {
          find: /^decode-named-character-reference$/,
          replacement: resolve(dependenciesRoot, "decode-named-character-reference/index.js"),
        },
        { find: /^valibot$/, replacement: resolve(dependenciesRoot, "valibot") },
      ],
    },
    define: {
      "import.meta.env.VITE_SESSIONS_SIDEBAR_PAGE_SIZE": JSON.stringify(env.SESSIONS_SIDEBAR_PAGE_SIZE ?? "25"),
    },
    server: {
      port: uiPort,
      strictPort: true,
      allowedHosts: ["codeline-preview.david-siewert.com"],
      proxy: {
        ...(oidcCallbackPath === undefined
          ? {}
          : {
              [oidcCallbackProxyContextResolve(oidcCallbackPath)]: `http://127.0.0.1:${apiPort}`,
            }),
        "/api": `http://127.0.0.1:${apiPort}`,
      },
    },
    build: {
      outDir: "dist/ui",
      emptyOutDir: false,
      chunkSizeWarningLimit: 999,
    },
  }
})
