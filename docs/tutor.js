"use strict";

const lessons = [
  {
    id: "signal", guide: "garageband.html", guideLabel: "GarageBand recording setup", title: "Capture a clean signal", duration: 8,
    steps: ["Connect the Artiphon INSTRUMENT 1 over USB or the Roland FP-10 over Bluetooth MIDI. Select its software instrument in GarageBand or Reason.",
      "Start with one second of silence. Play four short, separated notes with a little more force each time. Leave a second of silence at the end and export an eight-second take."],
    checks: ["Four distinct attacks", "quietLead"], listen: "Can you hear all four notes getting stronger? Describe any delay between touching the instrument and hearing it."
  },
  {
    id: "groove", guide: "grid.html", guideLabel: "Grid controls and drum routing", title: "Build a two-bar groove", duration: 4,
    steps: ["At 120 BPM, make a two-bar loop in 4/4. Tap kick and snare on the Trigger Finger or enter them on the monome grid for Kong, Redrum or a GarageBand kit.",
      "Put a short hit on every quarter note. Bounce exactly two bars, beginning on the first downbeat. Mute sustained backing tracks for the timing check."],
    checks: ["Eight audible beats", "quarterGrid"], listen: "Which accents establish the backbeat? Listen for one hit that feels early or late."
  },
  {
    id: "phrase", guide: "reason.html", guideLabel: "Reason keyboard and hardware setup", title: "Shape a melodic phrase", duration: 12,
    steps: ["Use the FP-10, Artiphon or monologue to record a call and response in a twelve-second clip.",
      "Play softly in the first half, leave a clear breath between phrases, then answer louder in the second half. Keep the instrument and track gain fixed."],
    checks: ["Louder response", "middleRest"], listen: "How does the answer change the melody? Identify one expressive decision you want to keep."
  },
  {
    id: "slices", guide: "chops.html", guideLabel: "Sampler chopping and key assignments", title: "Reorder a chopped break", duration: 8,
    steps: ["Trim a one-bar percussion loop at 120 BPM. Chop it into sixteenths and load the files into Kong, Battery, NN-XT, NN-19 or Mimic using the sampler guide.",
      "Record four bars. Play a sparse pattern in the first two and a denser variation in the last two. Bounce only the sampler and leave space between hits."],
    checks: ["Busier second half", "sixAttacks"], listen: "List the sampler, the order of your first four slices and the point where the new order changes the feel."
  },
  {
    id: "arrange", guide: "garageband.html", guideLabel: "Hardware audio routing", title: "Arrange a hardware performance", duration: 16,
    steps: ["At 120 BPM record eight bars. Begin with a Circuit or Tracker rhythm, bring in a monologue or FM-1 part, and use the last bar for a deliberate ending.",
      "Record each hardware audio return separately where available. Balance the parts, then export a sixteen-second stereo mix."],
    checks: ["Stereo export", "quarterActivity"], listen: "At which bar does each part enter? Can you follow the lead when both parts play? Name one edit you made after listening back."
  }
];

const criteria = {
  "Four distinct attacks": ["At least four separate attacks", m => m.attacks.length >= 4, m => m.attacks.length + " attacks detected", "Separate the four notes and shorten the release."],
  quietLead: ["Quiet first half-second", m => m.lead < 0.01, m => db(m.lead) + " dBFS at the opening", "Leave a moment of silence before the first note."],
  "Eight audible beats": ["At least eight attacks", m => m.attacks.length >= 8, m => m.attacks.length + " attacks detected", "Place one distinct drum hit on every beat."],
  quarterGrid: ["Attacks near at least seven of eight beats", m => m.beats >= 7, m => m.beats + "/8 quarter notes within 80 ms", "Check 120 BPM, trim to the downbeat and audition with the click."],
  "Louder response": ["Second-half RMS at least 3 dB above first", m => m.gain >= 3, m => m.gain.toFixed(1) + " dB change", "Play the response with greater velocity or use a more responsive sound."],
  middleRest: ["A pause near the middle of the clip", m => m.rest >= 0.2, m => m.rest.toFixed(2) + " s longest central gap", "Release the first phrase and allow its tail to fade before answering."],
  "Busier second half": ["More attacks in the second half", m => m.late > m.early, m => m.early + " early / " + m.late + " late", "Add a second-half fill with clear, separated transients."],
  sixAttacks: ["At least six distinct slice attacks", m => m.attacks.length >= 6, m => m.attacks.length + " attacks detected", "Use short percussive slices with space between triggers."],
  "Stereo export": ["A two-channel bounce", m => m.channels === 2, m => m.channels + " channel(s)", "Bounce the stereo master output."],
  quarterActivity: ["Audible signal in all four quarters", m => m.activeQuarters === 4, m => m.activeQuarters + "/4 sections active", "Check track routing and confirm the bounce spans the whole arrangement."]
};

function db(amplitude) { return (20 * Math.log10(Math.max(amplitude, 0.000001))).toFixed(1); }

function measure(audio) {
  const size = Math.max(1, Math.round(audio.sampleRate * 0.02));
  const energy = new Float64Array(Math.ceil(audio.length / size));
  let peak = 0;
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const samples = audio.getChannelData(c);
    for (let block = 0; block < energy.length; block++) {
      const start = block * size, end = Math.min(start + size, audio.length);
      let sum = 0;
      for (let i = start; i < end; i++) {
        peak = Math.max(peak, Math.abs(samples[i]));
        sum += samples[i] * samples[i];
      }
      energy[block] += sum / ((end - start) * audio.numberOfChannels);
    }
  }
  const rms = energy.map(Math.sqrt);
  const frameTime = size / audio.sampleRate;
  const attacks = [];
  let previous = 0, last = -1, rest = 0, gap = 0, earlyPower = 0, latePower = 0, lead = 0;
  const quarterPeaks = [0, 0, 0, 0];
  for (let i = 0; i < rms.length; i++) {
    const time = i * frameTime, value = rms[i];
    if (value > Math.max(0.012, previous * 1.65) && time - last >= 0.075) {
      attacks.push(time);
      last = time;
    }
    previous = value;
    if (time < 0.5) lead = Math.max(lead, value);
    if (time < audio.duration / 2) earlyPower += energy[i]; else latePower += energy[i];
    if (time >= audio.duration * 0.35 && time <= audio.duration * 0.65 && value < 0.01) {
      gap += frameTime;
      rest = Math.max(rest, gap);
    } else gap = 0;
    const q = Math.min(3, Math.floor(4 * time / audio.duration));
    quarterPeaks[q] = Math.max(quarterPeaks[q], value);
  }
  const early = attacks.filter(t => t < audio.duration / 2).length;
  return {duration: audio.duration, channels: audio.numberOfChannels, peak, attacks, lead, rest, early,
    late: attacks.length - early, gain: 10 * Math.log10((latePower + 1e-12) / (earlyPower + 1e-12)),
    activeQuarters: quarterPeaks.filter(p => p >= 0.012).length,
    beats: Array.from({length: 8}, (_, i) => i * 0.5).filter(t => attacks.some(a => Math.abs(a-t) <= 0.08)).length};
}

function rubric(lesson, m) {
  const target = lesson.duration;
  const items = [
    ["Export length within 10% of " + target + " seconds", Math.abs(m.duration - target) <= target * 0.1, m.duration.toFixed(2) + " s", "Adjust the export locators to the assignment length."],
    ["Peak between −40 and −0.1 dBFS", m.peak >= 0.01 && m.peak <= 10 ** (-0.1 / 20), db(m.peak) + " dBFS", "Check input and master levels, then bounce with some headroom."]
  ];
  for (const key of lesson.checks) {
    const [name, pass, evidence, tip] = criteria[key];
    items.push([name, pass(m), evidence(m), tip]);
  }
  return items.map(([name, pass, evidence, tip]) => ({name, pass, evidence, tip}));
}

const element = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const byId = id => document.getElementById(id);
let selected = lessons[0], attempts = [], playbackURLs = [];
const database = new Promise((resolve, reject) => {
  const open = indexedDB.open("frog-studio-tutor", 1);
  open.onupgradeneeded = () => open.result.createObjectStore("attempts", {keyPath: "id", autoIncrement: true});
  open.onsuccess = () => resolve(open.result);
  open.onerror = () => reject(open.error);
});

async function storeAttempt(attempt) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction("attempts", "readwrite");
    const request = tx.objectStore("attempts").add(attempt);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error || Error("Storage unavailable"));
  });
}

function saveFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = element("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function reviewBrief(take, assignment) {
  return ["FROG Studio Tutor — listening review", assignment.title, ...assignment.steps, "",
    "Recording: " + take.name, "Submitted: " + take.date, "Technical grade: " + take.score + "/4",
    ...take.results.map(r => (r.pass ? "Pass" : "Retry") + " — " + r.name + " (" + r.evidence + ")"),
    "", "My listening notes", take.reflection, "", "Listening question", assignment.listen,
    "", "Please listen to the attached take and cite a timestamp for each observation. Assess the assignment’s musical goal, suggest one concrete practice change, and say what to listen for on my next take."].join("\n");
}

function history() {
  playbackURLs.forEach(url => URL.revokeObjectURL(url));
  playbackURLs = [];
  const container = byId("history");
  container.replaceChildren();
  const saved = attempts.filter(a => a.lesson === selected.id).sort((a,b) => b.id - a.id);
  if (!saved.length) container.append(element("p", "Your first graded take for this assignment will appear here."));
  for (const [i, take] of saved.entries()) {
    const details = element("details", undefined, "attempt");
    details.open = i === 0;
    details.append(element("summary", "Take " + (saved.length-i) + " · " + take.score + "/4 technical checks · " + new Date(take.date).toLocaleString()));
    details.append(element("p", take.name));
    const player = element("audio");
    player.controls = true;
    player.preload = "none";
    const url = URL.createObjectURL(take.audio);
    playbackURLs.push(url);
    player.src = url;
    player.setAttribute("aria-label", "Play submitted take " + (saved.length-i));
    details.append(player);
    const results = element("ul");
    for (const r of take.results) results.append(element("li", (r.pass ? "Passed" : "Retry") + " — " + r.name + ". Measured " + r.evidence + ". " + (r.pass ? "" : r.tip)));
    details.append(results, element("p", "Your notes — " + take.reflection), element("p", "Listening review — " + selected.listen));
    const assignment = selected;
    const report = element("button", "Download review brief"), wav = element("button", "Download recording");
    report.onclick = () => saveFile(new Blob([reviewBrief(take, assignment)], {type: "text/plain"}), assignment.id + "-take-" + take.id + ".txt");
    wav.onclick = () => saveFile(take.audio, take.name);
    details.append(report, wav);
    container.append(details);
  }
}

function choose(lesson) {
  selected = lesson;
  for (const btn of byId("lessons").children) btn.setAttribute("aria-pressed", String(btn.dataset.lesson === lesson.id));
  const steps = element("ol");
  lesson.steps.forEach(s => steps.append(element("li", s)));
  const checks = element("ul");
  ["Length within 10% of " + lesson.duration + " seconds", "Peak between −40 and −0.1 dBFS", ...lesson.checks.map(key => criteria[key][0])].forEach(c => checks.append(element("li", c)));
  const guide = element("a", lesson.guideLabel);
  guide.href = lesson.guide;
  byId("brief").replaceChildren(element("h2", lesson.title), steps, guide, element("h3", "Technical rubric"), checks,
    element("p", "Each check earns one point. Attack counts estimate audible transients. Instrument identity, feel and musical choices need a listening review.", "small"),
    element("h3", "Listen back"), element("p", lesson.listen));
  byId("status").textContent = "";
  byId("submit-take").reset();
  history();
}
for (const lesson of lessons) {
  const button = element("button", lesson.title, "lesson");
  button.dataset.lesson = lesson.id;
  button.onclick = () => choose(lesson);
  byId("lessons").append(button);
}
choose(selected);

let ready = false;
database.then(db => {
  const req = db.transaction("attempts").objectStore("attempts").getAll();
  req.onsuccess = () => { attempts = req.result; ready = true; history(); };
  req.onerror = () => { byId("status").textContent = "Could not read saved takes. Reload the page to try again."; };
}).catch(() => { byId("status").textContent = "Local storage is unavailable. Allow site storage and reload to save takes."; });

byId("submit-take").onsubmit = async event => {
  event.preventDefault();
  const file = byId("recording").files[0], reflection = byId("reflection").value.trim();
  const status = byId("status");
  if (!ready) { status.textContent = "Local storage is unavailable or still loading. Allow site storage and try again."; return; }
  if (!reflection) { status.textContent = "Add a listening note before submitting."; return; }
  if (!file || file.size > 32 * 1024 * 1024) { status.textContent = "Choose a WAV file up to 32 MB."; return; }
  const controls = [...byId("lessons").children, byId("grade"), byId("recording"), byId("reflection")];
  controls.forEach(c => { c.disabled = true; });
  status.textContent = "Reading the waveform…";
  let context;
  try {
    const data = await file.arrayBuffer();
    const header = new Uint8Array(data, 0, Math.min(data.byteLength, 12));
    const type = String.fromCharCode(...header);
    if (!type.startsWith("RIFF") || type.slice(8) !== "WAVE") throw Error("Export the take as a PCM WAV and try again.");
    context = new AudioContext();
    let audio;
    try { audio = await context.decodeAudioData(data); } catch { throw Error("The browser could not decode this WAV. Export a fresh PCM WAV."); }
    const results = rubric(selected, measure(audio));
    const take = {lesson: selected.id, date: new Date().toISOString(), name: file.name, audio: file,
      reflection, results, score: results.filter(r => r.pass).length};
    try { take.id = await storeAttempt(take); }
    catch { throw Error("Could not save this take. Check browser storage space or submit a smaller bounce."); }
    attempts.push(take);
    history();
    byId("recording").value = "";
    status.textContent = "Saved. Technical grade " + take.score + "/4. Review the evidence below and submit a new take to retry.";
  } catch (error) { status.textContent = error.message || "Could not read this take."; }
  finally { if (context) await context.close().catch(() => {}); controls.forEach(c => { c.disabled = false; }); }
};
