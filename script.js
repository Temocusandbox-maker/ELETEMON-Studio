const DEFAULT_CODE = [
  '~rgb_led[1;2] {',
  '  COLOR[1] = color.rgb(255, 0, 255);',
  '  PIN[1, H1] = 13;',
  '  PIN[1, H2] = 12;',
  '  PIN[1, H3] = 11;',
  '  COLOR[2] = color.rgb(255, 255, 0);',
  '  PIN[2, H1] = 10;',
  '  PIN[2, H2] = 9;',
  '  PIN[2, H3] = 8;',
  '}',
  '',
  'cycle {',
  '  POWER[rgb_led:1]',
  '  UNPOWER[rgb_led:2]',
  '  funwait(250, MS)',
  '  UNPOWER[rgb_led:1]',
  '  POWER[rgb_led:2]',
  '  funwait(250, MS)',
  '}'
].join('\n');

function stripComments(code) {
  return code.replace(/\|\|[\s\S]*?\|\|/g, '');
}

function legKey(leg) {
  const clean = leg.trim().toLowerCase();
  if (clean === 'h1') return 'p1';
  if (clean === 'h2') return 'p2';
  if (clean === 'h3') return 'p3';
  return '';
}

function legNum(leg) {
  const clean = leg.trim().toLowerCase();
  if (clean === 'h1') return 1;
  if (clean === 'h2') return 2;
  if (clean === 'h3') return 3;
  return 0;
}

function compileLine(line, ctx) {
  line = line.trim();
  if (!line) return '';

  const mRepeat = line.match(/^repeat\.([a-zA-Z0-9_]+)[:;]?$/);
  if (mRepeat) {
    return mRepeat.at(1) + '();';
  }

  const mPrk = line.match(/^prk\[([a-zA-Z0-9_]+)\][:;]?$/);
  if (mPrk) {
    const v = mPrk.at(1);
    const info = ctx.vars[v] || { min: 0, max: 1 };
    return v + ' = (' + v + ' >= ' + info.max + ') ? ' + info.min + ' : (' + v + ' + 1);';
  }

  const mRgbLeg = line.match(/^(POWER|UNPOWER)\[rgb_led:([0-9]+)\s*,\s*(H1|H2|H3|lk)\][:;]?$/i);
  if (mRgbLeg) {
    const state = mRgbLeg.at(1).toUpperCase() === 'POWER' ? 'HIGH' : 'LOW';
    const idx = mRgbLeg.at(2);
    const leg = mRgbLeg.at(3).toLowerCase();
    if (leg === 'lk') {
      return '// lk (COM) подключён к GND';
    }
    const lIdx = legNum(leg);
    return 'digitalWrite(rgb_ledPins[' + idx + '][' + lIdx + '], ' + state + ');';
  }

  const mRgbAll = line.match(/^(POWER|UNPOWER)\[rgb_led:([0-9]+)(?:;([0-9]+))?\][:;]?$/i);
  if (mRgbAll) {
    const isPower = mRgbAll.at(1).toUpperCase() === 'POWER';
    const start = parseInt(mRgbAll.at(2), 10);
    const end = mRgbAll.at(3) ? parseInt(mRgbAll.at(3), 10) : start;
    const cmds = new Array();
    for (let idx = start; idx <= end; idx++) {
      const col = ctx.rgbColors[idx] || { r: 255, g: 255, b: 255 };
      if (isPower) {
        cmds.push('analogWrite(rgb_ledPins[' + idx + '][1], ' + col.r + ');');
        cmds.push('analogWrite(rgb_ledPins[' + idx + '][2], ' + col.g + ');');
        cmds.push('analogWrite(rgb_ledPins[' + idx + '][3], ' + col.b + ');');
      } else {
        cmds.push('analogWrite(rgb_ledPins[' + idx + '][1], 0);');
        cmds.push('analogWrite(rgb_ledPins[' + idx + '][2], 0);');
        cmds.push('analogWrite(rgb_ledPins[' + idx + '][3], 0);');
      }
    }
    return cmds.join(' ');
  }

  const mPow = line.match(/^(POWER|UNPOWER)\[([a-zA-Z_]+):([a-zA-Z0-9_]+)(?:;([0-9]+))?\][:;]?$/);
  if (mPow) {
    const state = mPow.at(1) === 'POWER' ? 'HIGH' : 'LOW';
    const type = mPow.at(2);
    const start = mPow.at(3);
    const end = mPow.at(4);
    const arrName = type + 'Pins';
    if (end) {
      return 'for (int _idx = ' + start + '; _idx <= ' + end + '; _idx++) { digitalWrite(' + arrName + '[_idx], ' + state + '); }';
    }
    return 'digitalWrite(' + arrName + '[' + start + '], ' + state + ');';
  }

  const mWait = line.match(/^funwait\(\s*([0-9]+)\s*,\s*(MS|S)\s*\)[:;]?$/i);
  if (mWait) {
    const val = parseInt(mWait.at(1), 10);
    const ms = mWait.at(2).toUpperCase() === 'S' ? val * 1000 : val;
    return 'delay(' + ms + ');';
  }

  const mAssign = line.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([^:;]+)[:;]?$/);
  if (mAssign && !line.startsWith('PIN') && !line.startsWith('COLOR')) {
    return mAssign.at(1) + ' = ' + mAssign.at(2).trim() + ';';
  }

  if (line === '_:' || line === '_') {
    return '}';
  }

  if (line === 'gsof:' || line === 'gsof') {
    return '} else {';
  }

  const mCond = line.match(/^(sof|dsof)\s+<([^>]+)>\s*@=\s*(.+?)[:;]?$/);
  if (mCond) {
    const kw = mCond.at(1) === 'sof' ? 'if' : '} else if';
    const target = mCond.at(2).trim();
    const val = mCond.at(3).trim();

    if (target.startsWith('brd[')) {
      ctx.usesBoard = true;
      return kw + ' (BOARD_NAME == ' + val + ') {';
    }

    const mBtn = target.match(/^butn(?:\[([0-9]+)\])?$/);
    if (mBtn) {
      const idx = mBtn.at(1) || '1';
      if (val === 'k') {
        return kw + ' (digitalRead(butnPins[' + idx + ']) == LOW) {';
      }
      const mHold = val.match(/^p\(\s*([0-9]+)\s*,\s*(MS|S)\s*\)$/i);
      if (mHold) {
        ctx.usesHold = true;
        const holdMs = mHold.at(2).toUpperCase() === 'S' ? parseInt(mHold.at(1), 10) * 1000 : parseInt(mHold.at(1), 10);
        return kw + ' (checkHold(' + idx + ', ' + holdMs + ')) {';
      }
    }

    return kw + ' (' + target + ' == ' + val + ') {';
  }

  return '// Нераспознанная строка: ' + line;
}

function buildPinArray(type, obj) {
  const keys = Object.keys(obj).map(Number);
  const maxIdx = keys.length ? Math.max.apply(null, keys) : 0;
  if (maxIdx === 0) {
    return { maxIdx: 0, code: '' };
  }
  const arr = new Array();
  arr.push(0);
  for (let i = 1; i <= maxIdx; i++) {
    arr.push(obj[i] || 0);
  }
  return {
    maxIdx: maxIdx,
    code: 'const int ' + type + 'Pins[' + (maxIdx + 1) + '] = {' + arr.join(', ') + '};'
  };
}

function parseHardwareBlocks(clean, ctx) {
  const blockRegex = /~([a-zA-Z_]+)\[[^\]]+\]\s*\{([\s\S]*?)\}/g;
  let match;
  while ((match = blockRegex.exec(clean)) !== null) {
    const devType = match.at(1);
    const body = match.at(2);

    const shortColor = /COLOR\[([0-9]+)\]\s*=\s*color\.rgb\(\s*([0-9]+)\s*,\s*([0-9]+)\s*,\s*([0-9]+)\s*\)\s*[:;]?/gi;
    let m;
    while ((m = shortColor.exec(body)) !== null) {
      if (devType === 'rgb_led') {
        const idx = parseInt(m.at(1), 10);
        ctx.rgbColors[idx] = {
          r: parseInt(m.at(2), 10),
          g: parseInt(m.at(3), 10),
          b: parseInt(m.at(4), 10)
        };
      }
    }

    const shortRgb = /PIN\[([0-9]+)\s*,\s*(H1|H2|H3|lk)\]\s*=\s*([0-9]+)\s*[:;]?/gi;
    while ((m = shortRgb.exec(body)) !== null) {
      if (devType === 'rgb_led') {
        const idx = parseInt(m.at(1), 10);
        const key = legKey(m.at(2));
        const pin = parseInt(m.at(3), 10);
        if (!ctx.rgbLegs[idx]) ctx.rgbLegs[idx] = { p1: 0, p2: 0, p3: 0 };
        if (key) ctx.rgbLegs[idx][key] = pin;
      }
    }

    const shortPin = /PIN\[([0-9]+)\]\s*=\s*([0-9]+)\s*[:;]?/g;
    while ((m = shortPin.exec(body)) !== null) {
      const idx = parseInt(m.at(1), 10);
      const pin = parseInt(m.at(2), 10);
      if (!ctx.pins[devType]) ctx.pins[devType] = {};
      ctx.pins[devType][idx] = pin;
    }
  }

  const fullColorRegex = /COLOR\[rgb_led:([0-9]+)\]\s*=\s*color\.rgb\(\s*([0-9]+)\s*,\s*([0-9]+)\s*,\s*([0-9]+)\s*\)\s*[:;]?/gi;
  while ((match = fullColorRegex.exec(clean)) !== null) {
    const idx = parseInt(match.at(1), 10);
    ctx.rgbColors[idx] = {
      r: parseInt(match.at(2), 10),
      g: parseInt(match.at(3), 10),
      b: parseInt(match.at(4), 10)
    };
  }

  const fullRgbRegex = /PIN\[rgb_led:([0-9]+)\s*,\s*(H1|H2|H3|lk)\]\s*=\s*([0-9]+)\s*[:;]?/gi;
  while ((match = fullRgbRegex.exec(clean)) !== null) {
    const idx = parseInt(match.at(1), 10);
    const key = legKey(match.at(2));
    const pin = parseInt(match.at(3), 10);
    if (!ctx.rgbLegs[idx]) ctx.rgbLegs[idx] = { p1: 0, p2: 0, p3: 0 };
    if (key) ctx.rgbLegs[idx][key] = pin;
  }

  const fullPinRegex = /PIN\[([a-zA-Z_]+):([0-9]+)\]\s*=\s*([0-9]+)\s*[:;]?/g;
  while ((match = fullPinRegex.exec(clean)) !== null) {
    const type = match.at(1);
    if (type === 'rgb_led') continue;
    const idx = parseInt(match.at(2), 10);
    const pin = parseInt(match.at(3), 10);
    if (!ctx.pins[type]) ctx.pins[type] = {};
    ctx.pins[type][idx] = pin;
  }
}

function buildWokwiDiagram(ctx) {
  const parts = new Array();
  const connections = new Array();

  parts.push({
    type: 'wokwi-arduino-uno',
    id: 'uno',
    top: 0,
    left: 0,
    attrs: {}
  });

  const rgbKeys = Object.keys(ctx.rgbLegs).map(Number).sort(function(a, b) { return a - b; });
  rgbKeys.forEach(function(idx, i) {
    const legs = ctx.rgbLegs[idx];
    const id = 'rgb' + idx;
    parts.push({
      type: 'wokwi-rgb-led',
      id: id,
      top: -120,
      left: -105 + i * 70,
      attrs: { common: 'cathode' }
    });
    connections.push([id + ':COM', 'uno:GND.1', 'black', ['v0']]);
    if (legs.p1 > 0) connections.push([id + ':R', 'uno:' + legs.p1, 'red', ['v0']]);
    if (legs.p2 > 0) connections.push([id + ':G', 'uno:' + legs.p2, 'green', ['v0']]);
    if (legs.p3 > 0) connections.push([id + ':B', 'uno:' + legs.p3, 'blue', ['v0']]);
  });

  const ledColors = ['red', 'yellow', 'green', 'blue', 'orange', 'white'];
  const ledKeys = Object.keys(ctx.pins.led).map(Number).sort(function(a, b) { return a - b; });
  ledKeys.forEach(function(idx, i) {
    const pin = ctx.pins.led[idx];
    if (pin > 0) {
      const ledId = 'led' + idx;
      const resId = 'r' + idx;
      const color = ledColors[(idx - 1) % ledColors.length];
      const leftPos = 20 + i * 50;
      parts.push({
        type: 'wokwi-led',
        id: ledId,
        top: -120,
        left: leftPos,
        attrs: { color: color }
      });
      parts.push({
        type: 'wokwi-resistor',
        id: resId,
        top: -50,
        left: leftPos - 10,
        attrs: { value: '220' }
      });
      connections.push(['uno:' + pin, resId + ':1', color, ['v0']]);
      connections.push([resId + ':2', ledId + ':A', color, ['v0']]);
      connections.push([ledId + ':C', 'uno:GND.1', 'black', ['v0']]);
    }
  });

  const butnKeys = Object.keys(ctx.pins.butn).map(Number).sort(function(a, b) { return a - b; });
  butnKeys.forEach(function(idx, i) {
    const pin = ctx.pins.butn[idx];
    if (pin > 0) {
      const btnId = 'btn' + idx;
parts.push({
type: 'wokwi-pushbutton',
id: btnId,
top: -90,
left: 130 + i * 75,
attrs: { color: 'green', xray: '1' }
});
connections.push([btnId + ':2.r', 'uno:GND.1', 'black', ['h0']]);
connections.push([btnId + ':1.r', 'uno:' + pin, 'green', ['v0']]);
}
});
const diagram = {
version: 1,
author: 'Артём Гриб',
editor: 'wokwi',
parts: parts,
connections: connections,
dependencies: {}
};
return JSON.stringify(diagram, null, 2);
}
function compileEletemon() {
try {
const raw = document.getElementById('source').value;
const clean = stripComments(raw);
const ctx = {
boardName: 'Arduino_UNO_r3',
usesBoard: false,
usesHold: false,
pins: { led: {}, butn: {} },
rgbLegs: {},
rgbColors: {},
vars: {},
macros: new Array()
};
parseHardwareBlocks(clean, ctx);
const varRegex = /*([a-zA-Z_][a-zA-Z0-9_])\s=\s*([0-9]+)(?:;([0-9]+))?/g;
let match;
while ((match = varRegex.exec(clean)) !== null) {
const name = match.at(1);
const vMin = parseInt(match.at(2), 10);
const vMax = match.at(3) !== undefined ? parseInt(match.at(3), 10) : vMin;
ctx.vars[name] = { min: vMin, max: vMax };
}
const repRegex = /rep\s*([a-zA-Z_]+)\[\*([a-zA-Z_]+):([0-9]+)\]\s*,\s*'[^']+'\s*,\s*COMMAND\s*\{([\s\S]*?)\}\s*n\s*=\s*([a-zA-Z0-9_]+)\s*/g;
while ((match = repRegex.exec(clean)) !== null) {
const iterVar = match.at(2);
const maxVal = match.at(3);
const body = match.at(4);
const macroName = match.at(5);
const bodyLines = body.split('\n').map(function(l) {
const c = compileLine(l, ctx);
return c ? '    ' + c : '';
}).filter(Boolean).join('\n');
ctx.macros.push(
'void ' + macroName + '() {\n' +
'  for (int ' + iterVar + ' = 1; ' + iterVar + ' <= ' + maxVal + '; ' + iterVar + '++) {\n' +
bodyLines + '\n' +
'  }\n' +
'}'
);
}
const cycleMatch = clean.match(/Cycle\s*{([\s\S]*)}/i);
let loopBody = '';
if (cycleMatch) {
const inner = cycleMatch.at(1);
const lastBrace = inner.lastIndexOf('}');
const cycleContent = lastBrace !== -1 ? inner.slice(0, lastBrace) : inner;
let indent = 1;
const outLines = new Array();
for (const rawLine of cycleContent.split('\n')) {
const trimmed = rawLine.trim();
if (!trimmed) continue;
if (trimmed === ':' || trimmed === '' || trimmed === 'gsof:' || trimmed === 'gsof' || trimmed.startsWith('dsof ')) {
indent = Math.max(1, indent - 1);
}
const compiled = compileLine(trimmed, ctx);
if (compiled) {
outLines.push('  '.repeat(indent) + compiled);
}
if (trimmed.endsWith(':') || trimmed.startsWith('sof ') || trimmed.startsWith('dsof ') || trimmed === 'gsof') {
indent++;
}
}
loopBody = outLines.join('\n');
}
const ledArr = buildPinArray('led', ctx.pins.led);
const butnArr = buildPinArray('butn', ctx.pins.butn);
const rgbKeys = Object.keys(ctx.rgbLegs).map(Number);
const maxRgb = rgbKeys.length ? Math.max.apply(null, rgbKeys) : 0;
const varDecls = Object.entries(ctx.vars)
.map(function(entry) { return 'int ' + entry.at(0) + ' = ' + entry.at(1).min + ';'; })
.join('\n');
const lines = new Array();
lines.push('// Сгенерировано компилятором ELETEMON Studio v1.8 (.etmn)');
lines.push('#include <Arduino.h>');
lines.push('');
if (ctx.usesBoard) {
lines.push('String BOARD_NAME = "' + ctx.boardName + '";');
lines.push('');
}
if (ledArr.code) lines.push(ledArr.code);
if (maxRgb > 0) {
const rows = new Array();
rows.push('{0, 0, 0, 0}');
for (let i = 1; i <= maxRgb; i++) {
const r = ctx.rgbLegs[i] || { p1: 0, p2: 0, p3: 0 };
rows.push('{0, ' + r.p1 + ', ' + r.p2 + ', ' + r.p3 + '}');
}
lines.push('const int rgb_ledPins[' + (maxRgb + 1) + '][4] = {' + rows.join(', ') + '};');
}
if (butnArr.code) lines.push(butnArr.code);
if (ledArr.code || maxRgb > 0 || butnArr.code) lines.push('');
if (varDecls) {
lines.push(varDecls);
lines.push('');
}
if (ctx.usesHold && butnArr.maxIdx > 0) {
lines.push('unsigned long butnHoldStart[' + (butnArr.maxIdx + 1) + '] = {0};');
lines.push('');
lines.push('bool checkHold(int idx, unsigned long ms) {');
lines.push('  if (digitalRead(butnPins[idx]) == LOW) {');
lines.push('    if (butnHoldStart[idx] == 0) butnHoldStart[idx] = millis();');
lines.push('    if (millis() - butnHoldStart[idx] >= ms) {');
lines.push('      butnHoldStart[idx] = 0;');
lines.push('      return true;');
lines.push('    }');
lines.push('  } else {');
lines.push('    butnHoldStart[idx] = 0;');
lines.push('  }');
lines.push('  return false;');
lines.push('}');
lines.push('');
}
if (ctx.macros.length > 0) {
lines.push(ctx.macros.join('\n\n'));
lines.push('');
}
lines.push('void setup() {');
if (ledArr.maxIdx > 0) lines.push('  for (int i = 1; i <= ' + ledArr.maxIdx + '; i++) pinMode(ledPins[i], OUTPUT);');
if (maxRgb > 0) {
lines.push('  for (int i = 1; i <= ' + maxRgb + '; i++) {');
lines.push('    for (int leg = 1; leg <= 3; leg++) {');
lines.push('      if (rgb_ledPins[i][leg] > 0) pinMode(rgb_ledPins[i][leg], OUTPUT);');
lines.push('    }');
lines.push('  }');
}
if (butnArr.maxIdx > 0) lines.push('  for (int i = 1; i <= ' + butnArr.maxIdx + '; i++) pinMode(butnPins[i], INPUT_PULLUP);');
lines.push('}');
lines.push('');
lines.push('void loop() {');
lines.push(loopBody);
lines.push('}');
document.getElementById('output').value = lines.join('\n');
document.getElementById('output-json').value = buildWokwiDiagram(ctx);
document.getElementById('status').textContent = 'Скомпилированы Arduino C++ и Wokwi diagram.json!';
} catch (err) {
document.getElementById('status').textContent = 'Ошибка компиляции: ' + err.message;
}
}
function showTab(mode) {
const outCpp = document.getElementById('output');
const outJson = document.getElementById('output-json');
const tabCpp = document.getElementById('tab-cpp');
const tabJson = document.getElementById('tab-json');
const hint = document.getElementById('out-hint');
if (mode === 'json') {
outCpp.hidden = true;
outJson.hidden = false;
tabCpp.classList.remove('active');
tabJson.classList.add('active');
hint.textContent = 'Вставь во вкладку diagram.json в Wokwi';
} else {
outCpp.hidden = false;
outJson.hidden = true;
tabCpp.classList.add('active');
tabJson.classList.remove('active');
hint.textContent = 'Готово для Arduino IDE и Wokwi';
}
}
function loadExample() {
document.getElementById('source').value = DEFAULT_CODE;
compileEletemon();
}
function copyCode() {
showTab('cpp');
const out = document.getElementById('output');
out.select();
document.execCommand('copy');
document.getElementById('status').textContent = 'Скетч Arduino C++ скопирован в буфер обмена!';
}
function copyJson() {
showTab('json');
const outJson = document.getElementById('output-json');
outJson.select();
document.execCommand('copy');
document.getElementById('status').textContent = 'Wokwi diagram.json скопирован в буфер обмена!';
}
function downloadEtmn() {
const code = document.getElementById('source').value;
const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
const url = URL.createObjectURL(blob);
const a = document.createElement('a');
a.href = url;
a.download = 'main.etmn';
a.click();
URL.revokeObjectURL(url);
document.getElementById('status').textContent = 'Файл main.etmn сохранён на устройство!';
}
function openEtmnFile(e) {
const file = e.target.files.item(0);
if (!file) return;
const reader = new FileReader();
reader.onload = function(ev) {
document.getElementById('source').value = ev.target.result;
compileEletemon();
document.getElementById('status').textContent = 'Загружен файл: ' + file.name;
};
reader.readAsText(file);
}
document.getElementById('btn-compile').addEventListener('click', compileEletemon);
document.getElementById('btn-copy').addEventListener('click', copyCode);
document.getElementById('btn-copy-json').addEventListener('click', copyJson);
document.getElementById('btn-download').addEventListener('click', downloadEtmn);
document.getElementById('btn-open').addEventListener('click', function() {
document.getElementById('file-input').click();
});
document.getElementById('file-input').addEventListener('change', openEtmnFile);
document.getElementById('btn-reset').addEventListener('click', loadExample);
document.getElementById('tab-cpp').addEventListener('click', function() { showTab('cpp'); });
document.getElementById('tab-json').addEventListener('click', function() { showTab('json'); });
loadExample();
