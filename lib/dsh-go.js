/**
 * dsh-go owns the Node engine running inside PRoot on Android.
 * Killing or respawning that engine here would fight the Flutter supervisor;
 * write the host patches, then let the user stop and start the engine.
 */
export function restartNote() {
  return "补丁已就绪。请在 dsh-go 中停止并重新启动引擎后再使用；dsh-go 由应用管理，本插件不会自行结束或重拉进程。";
}

export function scheduleRestart() {
  return {
    restarting: false,
    manual: true,
    clean: true,
    note: restartNote(),
  };
}

export function scheduleCleanupRestart() {
  return {
    restarting: false,
    manual: true,
    clean: true,
    note: "插件已从 dsh-go 的配置中移除。请停止并重新启动引擎使更改生效；临时文件会在之后清理。",
  };
}
