'use strict';

const byId = id => document.getElementById(id);
const grid = byId('grid');
const profileSelect = byId('profile');
const modeSelect = byId('mode');
const inputSelect = byId('midi-input');
const outputSelect = byId('midi-output');
const profiles = {
  redrum: { voices: 10, program: 0 },
  kong: { voices: 16, program: 0 },
  garageband: { voices: 6, program: 0 },
  synth: { voices: 0, program: 80 }
};
const drumNames = ['Kick', 'Snare', 'Closed hat', 'Open hat', 'Clap', 'Low tom'];
const drumChannel = 9; // MIDI status nibble 9 is the percussion channel (10 on a DAW).
const melodyChannel = 0; // Channel 1 on a DAW.
const velocity = 96;
const ticksPerBeat = 480;
const ticksPerStep = ticksPerBeat / 4;
const gateTicks = 60;
const pattern = Array.from({ length: 16 }, () => Array(64).fill(false));
for (const [voice, steps] of [[0, [0, 8]], [1, [4, 12]], [2, [0, 2, 4, 6, 8, 10, 12, 14]]]) {
  for (const step of steps) pattern[voice][step] = true;
}

let drumProfileKey = 'redrum';
let drumProfile = profiles.redrum;
let page = 0;
let bank = 0;
let octave = 0;
let tempo = 120;
let length = 16;
let playhead = -1;
let nextStep = 0;
let nextTime = 0;
let playback = null;
let access;
let input;
let output;
const held = new Map();
const drumNotes = new Map();
const melodic = () => modeSelect.value === 'melody';
const pageCount = () => Math.ceil(length / 8);
const stepDuration = () => 60000 / tempo / 4;

function send(port, message) {
  if (!port || port.state === 'disconnected') return;
  try {
    port.send(message);
  } catch (error) {
    byId('midi-status').textContent = 'MIDI send failed (' + error.name + ').';
  }
}

function programChange() {
  const profile = profiles[profileSelect.value];
  send(output, [0xc0 | (profile.voices ? drumChannel : melodyChannel), profile.program]);
}

function populate(select, ports) {
  const selected = select.value;
  const connected = Array.from(ports.values()).filter(port => port.state === 'connected');
  select.replaceChildren(new Option(connected.length ? 'None' : 'No devices found', ''));
  for (const port of connected) select.add(new Option(port.name || port.id, port.id));
  if (connected.some(port => port.id === selected)) select.value = selected;
  select.disabled = !connected.length;
}

function listenForNotes(event) {
  const [status, data1, data2] = event.data;
  const type = status & 0xf0;
  const channel = (status & 15) + 1;
  if (type === 0xb0 && byId('auto-switch').checked) {
    if (data1 === 80 && data2 > 0) {
      modeSelect.value = 'melody';
      changeMode();
      byId('midi-test').textContent = `DAW switch → melodic mode (CC80 ch${channel})`;
      return;
    }
    if (data1 === 81 && data2 > 0) {
      modeSelect.value = 'drums';
      changeMode();
      byId('midi-test').textContent = `DAW switch → drum mode (CC81 ch${channel})`;
      return;
    }
  }
  if (type !== 0x80 && type !== 0x90) return;
  const action = type === 0x90 && data2 ? 'Note on' : 'Note off';
  byId('midi-test').textContent = `${action} · note ${data1} · velocity ${data2} · channel ${channel}`;
}

function selectInput() {
  if (input) input.onmidimessage = null;
  input = access.inputs.get(inputSelect.value);
  if (input) input.onmidimessage = listenForNotes;
  byId('midi-test').textContent = input
    ? 'Tap a pad or key to see its note and velocity.'
    : 'Select a MIDI input to test it.';
}

function selectOutput() {
  releaseNotes();
  output = access.outputs.get(outputSelect.value);
  programChange();
}

function refreshPorts() {
  populate(inputSelect, access.inputs);
  populate(outputSelect, access.outputs);
  if (input !== access.inputs.get(inputSelect.value)) selectInput();
  if (output !== access.outputs.get(outputSelect.value)) selectOutput();
}

byId('connect').addEventListener('click', async event => {
  const button = event.currentTarget;
  const status = byId('midi-status');
  if (!navigator.requestMIDIAccess) {
    status.textContent = 'Web MIDI is unavailable. Open the HTTPS site in a browser with Web MIDI support.';
    return;
  }
  button.disabled = true;
  try {
    access = await navigator.requestMIDIAccess();
    access.onstatechange = refreshPorts;
    status.textContent = 'MIDI enabled. Select a port.';
    refreshPorts();
  } catch (error) {
    status.textContent = 'MIDI access failed (' + error.name + ').';
    button.disabled = false;
  }
});
inputSelect.addEventListener('change', selectInput);
outputSelect.addEventListener('change', selectOutput);

function finishDrum(note) {
  const active = drumNotes.get(note);
  if (!active) return;
  clearTimeout(active.timer);
  send(active.port, [0x80 | drumChannel, note, 0]);
  drumNotes.delete(note);
}

function hitDrum(note) {
  if (!output) return;
  finishDrum(note);
  send(output, [0x90 | drumChannel, note, velocity]);
  drumNotes.set(note, {
    port: output,
    timer: setTimeout(() => finishDrum(note), stepDuration() * gateTicks / ticksPerStep)
  });
}

function melodicNote(index) {
  return 36 + (7 - Math.floor(index / 8)) * 8 + index % 8 + octave * 12;
}

function holdNote(index) {
  if (!melodic() || held.has(index)) return;
  const note = melodicNote(index);
  held.set(index, { note, port: output });
  send(output, [0x90 | melodyChannel, note, velocity]);
  render();
}

function releaseNote(index) {
  const active = held.get(index);
  if (!active) return;
  send(active.port, [0x80 | melodyChannel, active.note, 0]);
  held.delete(index);
  render();
}

function releaseNotes() {
  for (const note of drumNotes.keys()) finishDrum(note);
  for (const index of held.keys()) releaseNote(index);
}

function playStep() {
  const now = performance.now();
  if (now - nextTime >= stepDuration()) {
    const missed = Math.floor((now - nextTime) / stepDuration());
    nextStep = (nextStep + missed) % length;
    nextTime += missed * stepDuration();
  }
  playhead = nextStep;
  for (let voice = 0; voice < drumProfile.voices; voice++) {
    if (pattern[voice][playhead]) hitDrum(36 + voice);
  }
  nextStep = (playhead + 1) % length;
  nextTime += stepDuration();
  playback = setTimeout(playStep, Math.max(0, nextTime - performance.now()));
  render();
}

function stop() {
  clearTimeout(playback);
  playback = null;
  playhead = -1;
  releaseNotes();
  render();
}

function togglePlayback() {
  if (playback !== null) {
    stop();
    return;
  }
  nextStep = 0;
  nextTime = performance.now();
  playStep();
}

function setMode() {
  stop();
  byId('drum-controls').hidden = melodic();
  byId('melody-controls').hidden = !melodic();
  render();
}

profileSelect.addEventListener('change', () => {
  const profile = profiles[profileSelect.value];
  if (profile.voices) {
    drumProfileKey = profileSelect.value;
    drumProfile = profile;
  }
  bank = 0;
  modeSelect.value = profile.voices ? 'drums' : 'melody';
  setMode();
  programChange();
});
function changeMode() {
  profileSelect.value = melodic() ? 'synth' : drumProfileKey;
  setMode();
  programChange();
}

modeSelect.addEventListener('change', changeMode);
byId('play').addEventListener('click', togglePlayback);
byId('export').addEventListener('click', exportPattern);
byId('clear').addEventListener('click', () => {
  for (const voice of pattern) voice.fill(false);
  render();
});

function bindNumber(id, min, max, initial, update) {
  const field = byId(id);
  field.addEventListener('change', () => {
    const value = field.value === '' ? initial : Math.round(field.valueAsNumber);
    field.value = Math.max(min, Math.min(max, value));
    update(Number(field.value));
  });
}

bindNumber('tempo', 30, 300, 120, value => { tempo = value; });
bindNumber('length', 1, 64, 16, value => {
  stop();
  length = value;
  page = Math.min(page, pageCount() - 1);
  render();
});

function shiftOctave(change) {
  releaseNotes();
  octave = Math.max(-3, Math.min(2, octave + change));
  render();
}

byId('octave-down').addEventListener('click', () => shiftOctave(-1));
byId('octave-up').addEventListener('click', () => shiftOctave(1));
window.addEventListener('blur', releaseNotes);
window.addEventListener('pagehide', stop);

const controls = [
  { label: () => playback === null ? 'Play' : 'Stop', text: () => playback === null ? '▶' : '■', action: togglePlayback },
  { label: 'Previous page', text: '‹', action: () => page--, disabled: () => page === 0 },
  { label: 'Next page', text: '›', action: () => page++, disabled: () => page + 1 >= pageCount() },
  ...Array.from({ length: 3 }, (_, index) => ({
    label: 'Drum bank ' + (index + 1),
    text: String.fromCharCode(65 + index),
    action: () => { bank = index; },
    disabled: () => index * 6 >= drumProfile.voices,
    lit: () => bank === index
  })),
  { label: 'Switch to melodic mode', text: '♪', action: () => {
    modeSelect.value = 'melody';
    changeMode();
  } },
  { label: 'Export MIDI', text: '↓', action: exportPattern }
];

function activateCell(index) {
  if (melodic()) {
    holdNote(index);
    releaseNote(index);
    return;
  }
  const row = Math.floor(index / 8);
  const column = index % 8;
  if (row === 7) {
    controls[column].action();
  } else if (row === 6) {
    page = column;
  } else {
    const voice = bank * 6 + row;
    const step = page * 8 + column;
    pattern[voice][step] = !pattern[voice][step];
    if (pattern[voice][step]) hitDrum(36 + voice);
  }
  render();
}

const cells = Array.from({ length: 64 }, (_, index) => {
  const cell = document.createElement('button');
  cell.type = 'button';
  cell.className = 'pad';
  cell.addEventListener('click', event => {
    if (!melodic() || event.detail === 0) activateCell(index);
  });
  cell.addEventListener('pointerdown', event => {
    if (!melodic() || event.button !== 0) return;
    cell.setPointerCapture(event.pointerId);
    holdNote(index);
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) {
    cell.addEventListener(event, () => releaseNote(index));
  }
  for (const event of ['keydown', 'keyup']) {
    cell.addEventListener(event, key => {
      if (!melodic() || (key.key !== ' ' && key.key !== 'Enter')) return;
      key.preventDefault();
      if (event === 'keyup') releaseNote(index);
      else if (!key.repeat) holdNote(index);
    });
  }
  grid.append(cell);
  return cell;
});

function setPad(cell, { label, text = '', lit = false, disabled = false, toggle = false, control = false }) {
  cell.setAttribute('aria-label', label);
  cell.title = label;
  cell.textContent = text;
  cell.disabled = disabled;
  cell.classList.toggle('on', lit);
  cell.classList.toggle('control', control);
  if (toggle) cell.setAttribute('aria-pressed', String(lit));
  else cell.removeAttribute('aria-pressed');
}

function render() {
  const profile = profiles[profileSelect.value];
  byId('profile-info').textContent = `Program Change ${profile.program} · MIDI channel ${profile.voices ? 10 : 1}`;
  byId('play').textContent = playback === null ? 'Play' : 'Stop';
  byId('octave').textContent = 'Octave ' + octave;
  byId('octave-down').disabled = octave === -3;
  byId('octave-up').disabled = octave === 2;
  byId('grid-status').textContent = melodic()
    ? `Notes ${melodicNote(56)}–${melodicNote(7)} · MIDI channel 1`
    : `Page ${page + 1} / ${pageCount()} · Bank ${bank + 1} · MIDI channel 10`;
  byId('grid-help').textContent = melodic()
    ? 'Hold a pad to play. Notes rise by one semitone to the right and eight per row up.'
    : 'Top six rows edit sixteenth notes. Row 7 selects a page and shows the playhead. Bottom row controls playback, pages, banks, mode and export.';
  cells.forEach((cell, index) => {
    const row = Math.floor(index / 8);
    const column = index % 8;
    const step = page * 8 + column;
    const voice = bank * 6 + row;
    if (melodic()) {
      const note = melodicNote(index);
      setPad(cell, { label: 'MIDI note ' + note, text: note, lit: held.has(index) });
    } else if (row === 7) {
      const control = controls[column];
      setPad(cell, {
        label: typeof control.label === 'function' ? control.label() : control.label,
        text: typeof control.text === 'function' ? control.text() : control.text,
        disabled: control.disabled?.(),
        lit: control.lit?.(),
        control: true
      });
    } else if (row === 6) {
      setPad(cell, {
        label: 'Go to page ' + (column + 1),
        text: column < pageCount() ? column + 1 : '',
        lit: playhead === -1 ? column === page : step === playhead,
        disabled: column >= pageCount(),
        control: true
      });
    } else {
      const name = drumNames[voice] || 'Drum slot ' + (voice + 1);
      setPad(cell, {
        label: `${name}, note ${36 + voice}, step ${step + 1}`,
        lit: Boolean(pattern[voice]?.[step]),
        disabled: voice >= drumProfile.voices || step >= length,
        toggle: true
      });
    }
  });
}

function variableLength(value) {
  const bytes = [value & 127];
  while ((value >>= 7) !== 0) bytes.unshift((value & 127) | 128);
  return bytes;
}

function encodePattern() {
  const microseconds = Math.round(60000000 / tempo);
  const track = [0, 0xff, 0x51, 3, microseconds >> 16, (microseconds >> 8) & 255, microseconds & 255];
  let lastTick = 0;
  function event(tick, ...message) {
    track.push(...variableLength(tick - lastTick), ...message);
    lastTick = tick;
  }
  for (let step = 0; step < length; step++) {
    const notes = [];
    for (let voice = 0; voice < drumProfile.voices; voice++) {
      if (pattern[voice][step]) notes.push(36 + voice);
    }
    const tick = step * ticksPerStep;
    for (const note of notes) event(tick, 0x90 | drumChannel, note, velocity);
    for (const note of notes) event(tick + gateTicks, 0x80 | drumChannel, note, 0);
  }
  event(length * ticksPerStep, 0xff, 0x2f, 0);
  return new Uint8Array([
    0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, ticksPerBeat >> 8, ticksPerBeat & 255,
    0x4d, 0x54, 0x72, 0x6b, track.length >>> 24, (track.length >>> 16) & 255,
    (track.length >>> 8) & 255, track.length & 255,
    ...track
  ]);
}

function exportPattern() {
  const url = URL.createObjectURL(new Blob([encodePattern()], { type: 'audio/midi' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'frog-studio-pattern.mid';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

render();
