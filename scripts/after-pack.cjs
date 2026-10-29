// electron-builder hook: ad-hoc sign the finished .app before it goes into the
// dmg. There is no Developer ID certificate, so macOS asks for a one-time
// approval on first open (see README). Ad-hoc signing makes the bundle valid
// (Info.plist edits and all) so that approval is the only step.
const { execFileSync } = require("node:child_process");
const path = require("node:path");

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== "darwin") return;
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  execFileSync("codesign", ["--force", "--deep", "-s", "-", app], { stdio: "inherit" });
  execFileSync("codesign", ["--verify", "--deep", "--strict", app], { stdio: "inherit" });
};
