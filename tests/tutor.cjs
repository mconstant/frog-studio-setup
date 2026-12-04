// Serve docs locally and run with Playwright installed: node tests/tutor.cjs <base-url>
const assert = require("node:assert/strict");
const {chromium} = require("playwright");

function wav(seconds, hits) {
  const rate = 22050, frames = rate * seconds;
  const bytes = Buffer.alloc(44 + frames * 2);
  bytes.write("RIFF"); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24); bytes.writeUInt32LE(rate * 2, 28); bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34); bytes.write("data", 36); bytes.writeUInt32LE(frames * 2, 40);
  for (const onset of hits) {
    for (let i = 0; i < 1800; i++) {
      bytes.writeInt16LE(Math.round(12000 * Math.sin(i * 0.09) * Math.exp(-i / 500)), 44 + 2 * (Math.round(rate * onset) + i));
    }
  }
  return bytes;
}

(async () => {
  const base = new URL(process.argv[2]);
  const browser = await chromium.launch({executablePath: process.env.CHROME_BINARY || undefined, args: ["--no-sandbox"]});
  try {
    const page = await browser.newPage();
    const errors = [], transfers = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("request", r => { if (["http:", "https:"].includes(new URL(r.url()).protocol)) transfers.push([r.method(), new URL(r.url()).origin]); });
    await page.goto(new URL("tutor.html", base).href);
    assert.equal(await page.locator(".lesson").count(), 5);
    await page.getByRole("button", {name: "Build a two-bar groove"}).click();
    async function submit(name, buffer) {
      await page.locator("#recording").setInputFiles({name, mimeType: "audio/wav", buffer});
      await page.locator("#reflection").fill("The snare accents the backbeat.");
      await page.locator("#grade").click();
    }
    await submit("invalid.wav", Buffer.from("not audio"));
    await page.getByText("Export the take as a PCM WAV and try again.").waitFor();
    await submit("practice.wav", wav(2, []));
    await page.getByText("Saved. Technical grade 0/4.", {exact: false}).waitFor();
    await submit("revision.wav", wav(4, Array.from({length: 8}, (_, i) => i / 2)));
    await page.getByText("Saved. Technical grade 4/4.", {exact: false}).waitFor();
    await page.reload();
    await page.getByRole("button", {name: "Build a two-bar groove"}).click();
    await page.getByText(/Take 2 · 4\/4/).waitFor();
    assert.equal(await page.locator(".attempt").count(), 2);
    const take = page.locator(".attempt").first();
    const blobSize = await take.locator("audio").evaluate(async a => (await (await fetch(a.src)).blob()).size);
    assert.equal(blobSize, wav(4, []).length);
    const download = page.waitForEvent("download");
    await take.getByRole("button", {name: "Download review brief"}).click();
    const brief = await download;
    assert.match(brief.suggestedFilename(), /groove-take-\d+\.txt/);
    const chunks = [];
    for await (const piece of await brief.createReadStream()) chunks.push(piece);
    assert.match(Buffer.concat(chunks).toString(), /4\/4[\s\S]+snare accents/);
    await page.getByRole("button", {name: "Shape a melodic phrase"}).click();
    assert.equal(await page.locator(".attempt").count(), 0);
    await page.setViewportSize({width: 375, height: 750});
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    assert(transfers.every(([method, origin]) => method === "GET" && origin === base.origin));
    console.log("PASS: assignments, invalid WAV, measured grades, retries, persisted audio, review handoff, local-only requests and mobile width");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
