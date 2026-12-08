// Opens a visible Claude Code window in the project folder, as if you had typed the command yourself.
// It keeps Claude's normal permission prompts. The command is fixed: nothing from the web page reaches it.
const { spawn } = require("child_process");
const { root } = require("./config");

const COMMAND = 'claude --chrome "update my tweets"';

function launchClaude(command = COMMAND) {
  if (process.platform !== "win32") throw Object.assign(new Error("The button works only on Windows"), { status: 501 });
  // Start a fresh session even if this server was itself started by Claude Code.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^CLAUDE/i.test(k)));
  return new Promise((resolve, reject) => {
    const p = spawn("cmd.exe", ["/d", "/c", `start "Update my tweets" cmd.exe /k ${command}`],
      { cwd: root, env, stdio: "ignore", windowsVerbatimArguments: true, windowsHide: true });
    p.on("error", reject);
    p.on("exit", (code) => (code ? reject(new Error("Could not open the Claude window")) : resolve()));
  });
}

module.exports = { launchClaude };
