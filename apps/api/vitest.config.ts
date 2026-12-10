import { defineConfig } from "vitest/config";
import path from "node:path";

const sharedSrc = path.resolve(__dirname, "../../packages/shared/src/index.ts");
const adaptersSrc = path.resolve(__dirname, "../../packages/adapters/src/index.ts");

export default defineConfig({
  resolve: {
    alias: {
      "@eha/shared": sharedSrc,
      "@eha/adapters": adaptersSrc
    }
  },
  ssr: {
    external: ["node:sqlite"]
  },
  test: {
    environment: "node",
    // 串行跑文件：避免多 worker 同时写 SSR 临时缓存时的权限冲突，CI 与本地结果一致。
    fileParallelism: false,
    server: {
      deps: {
        external: ["node:sqlite"]
      }
    }
  }
});
