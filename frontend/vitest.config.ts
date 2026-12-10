import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // 串行跑文件：避免多 worker 同时写 SSR 临时缓存时的权限冲突。
    fileParallelism: false
  }
});
