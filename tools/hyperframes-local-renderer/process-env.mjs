const CHILD_ENV_KEYS = [
  "PATH", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA",
  "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "TMPDIR",
  "XDG_CACHE_HOME", "XDG_CONFIG_HOME", "XDG_DATA_HOME",
  "LANG", "LC_ALL"
];

export function buildChildEnvironment(source = process.env) {
  const childEnv = Object.fromEntries(
    CHILD_ENV_KEYS.filter(key => typeof source[key] === "string" && source[key].length > 0)
      .map(key => [key, source[key]])
  );
  childEnv.HYPERFRAMES_NO_TELEMETRY = "1";
  childEnv.DO_NOT_TRACK = "1";
  return childEnv;
}
