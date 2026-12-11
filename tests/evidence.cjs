const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const retentionDays = 3;
const marker = ".frog-tutor-run";

function flag(name) {
  const value = process.env[name] ?? "on";
  if (value !== "on" && value !== "off") throw new Error(name + " must be on or off");
  return value === "on";
}

async function prepareStore() {
  const requested = process.env.FROG_TUTOR_EVIDENCE ?? path.join(os.homedir(), ".local", "state", "frog-tutor");
  const directory = path.resolve(requested);
  await fs.mkdir(directory, {recursive: true, mode: 0o700});
  const stat = await fs.lstat(directory);
  if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o077)) {
    throw new Error("The evidence store must be an owner-only directory (0700)");
  }
  const root = await fs.realpath(directory);
  const checkout = await fs.realpath(path.resolve(__dirname, ".."));
  if (root === checkout || root.startsWith(checkout + path.sep)) {
    throw new Error("Choose an evidence directory outside the portal checkout");
  }
  const cutoff = Date.now() - retentionDays * 86400000;
  for (const entry of await fs.readdir(root, {withFileTypes: true})) {
    if (!entry.isDirectory() || !/^run-[A-Za-z0-9]{6}$/.test(entry.name)) continue;
    const candidate = path.join(root, entry.name);
    const metadata = await fs.lstat(path.join(candidate, marker)).catch(err => {
      if (err.code === "ENOENT") return null;
      throw err;
    });
    if (metadata?.isFile() && metadata.mtimeMs < cutoff) {
      await fs.rm(candidate, {recursive: true, force: true});
    }
  }
  return root;
}

async function createRun() {
  const directory = await fs.mkdtemp(path.join(await prepareStore(), "run-"));
  await fs.writeFile(path.join(directory, marker), "", {mode: 0o600});
  return directory;
}

async function verifyVideo(browser, file) {
  const page = await browser.newPage();
  try {
    await page.route("https://evidence.invalid/replay.webm", route =>
      route.fulfill({path: file, contentType: "video/webm"}));
    await page.setContent('<video muted src="https://evidence.invalid/replay.webm" preload="auto"></video>');
    await page.waitForFunction(() => document.querySelector("video").readyState >= 2, null, {timeout: 5000});
    return await page.locator("video").evaluate(video => {
      // Reading the first frame exercises Chromium's media decoder.
      const canvas = document.createElement("canvas");
      canvas.getContext("2d").drawImage(video, 0, 0);
      return {status: "verified", width: video.videoWidth, height: video.videoHeight};
    });
  } finally {
    await page.close();
  }
}

module.exports = {createRun, flag, prepareStore, verifyVideo};
