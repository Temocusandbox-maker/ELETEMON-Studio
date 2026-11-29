const DEFAULT_CODE = [
  '~brd[1;1, NAME]',
  '~mbrd[1;1]',
  '',
  '~led[1;6] {',
  '  PIN[led:1] = 13:',
  '  PIN[led:2] = 12:',
  '  PIN[led:3] = 11:',
  '  PIN[led:4] = 10:',
  '  PIN[led:5] = 9:',
  '  PIN[led:6] = 8:',
  '}',
  '',
  '~rgb_led[1;2] {',
  '  COLOR;PIN[rgb_led:1] = color.rgb(0, 255, 120);7:',
  '  COLOR;PIN[rgb_led:2] = color.rgb(255, 0, 60);6:',
  '}',
  '',
  '~butn[1;1] {',
  '  PIN[butn:1] = 2:',
  '}',
  '',
  '*mode = 0;2',
  '',
  "rep(led[*i:6], 'i+.+', COMMAND {",
  '  POWER[led:i]:',
  '  funwait(150, MS):',
  '  UNPOWER[led:i]:',
  '  funwait(70, MS):',
  '} n = ledmode1)',
  '',
  "rep(led[*j:6], 'j+.+', COMMAND {",
  '  POWER[led:j]:',
  '  POWER[rgb_led:2]:',
  '  funwait(60, MS):',
  '  UNPOWER[led:j]:',
  '  UNPOWER[rgb_led:2]:',
  '  funwait(60, MS):',
  '} n = ledmode2)',
  '',
  'Cycle {',
  '  sof <brd[1, #NAME]> @= "Arduino_UNO_r3":',
  '',
  '    sof <butn> @= p(3, S):',
  '      mode = 0:',
  '      UNPOWER[led:1;6]:',
  '      UNPOWER[rgb_led:1;2]:',
  '    _:',
  '',
  '    sof <butn> @= k:',
  '      prk[mode]:',
  '      funwait(200, MS):',
  '    _:',
  '',
  '    sof <mode> @= 0:',
  '      UNPOWER[led:1;6]:',
  '      POWER[rgb_led:1]:',
  '      UNPOWER[rgb_led:2]:',
  '    dsof <mode> @= 1:',
  '      POWER[rgb_led:1]:',
  '      UNPOWER[rgb_led:2]:',
  '      repeat.ledmode1',
  '    dsof <mode> @= 2:',
  '      UNPOWER[rgb_led:1]:',
  '      repeat.ledmode2',
  '    _:',
  '',
  '  gsof:',
  '    POWER[rgb_led:2]:',
  '    funwait(500, MS):',
  '    UNPOWER[rgb_led:2]:',
  '    funwait(500, MS):',
  '  _:',
  '}'
].join('\n');

function stripComments(code) {
  return code.replace(/\|\|[\s\S]*?\|\|/g, '');
}

function compileLine(line, ctx) {
  line = line.trim();
  if (!line) return '';

  const mRepeat = line.match(/^repeat\.([a-zA-Z0-9_]+):?$/);
  if (mRepeat) {
    return mRepeat.at(1) + '();';
  }

  const mPrk = line.match(/^prk\[([a-zA-Z0-9_]+)\]:?$/);
  if (mPrk) {
    const v = mPrk.at(1);
    const info = ctx.vars[v] || { min: 0, max: 1 };
    return v + ' = (' + v + ' >= ' + info.max + ') ? ' + info.min + ' : (' + v + ' + 1);';
  }

  const mPow = line.match(/^(POWER|UNPOWER)\[([a-zA-Z_]+):([a-zA-Z0-9_]+)(?:;([0-9]+))?\]:?$/);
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

  const mWait = line.match(/^funwait\(\s*([0-9]+)\s*,\s*(MS|S)\s*\):?$/i);
  if (mWait) {
    const val = parseInt(mWait.at(1), 10);
    const ms = mWait.at(2).toUpperCase() === 'S' ? val * 1000 : val;
    return 'delay(' + ms + ');';
  }

  const mAssign = line.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([^:]+):?$/);
  if (mAssign && !line.startsWith('PIN') && !line.startsWith('COLOR')) {
    return mAssign.at(1) + ' = ' + mAssign.at(2).trim() + ';';
  }

  if (line === '_:' || line === '_') {
    return '}';
  }

  if (line === 'gsof:' || line === 'gsof') {
    return '} else {';
  }

  const mCond = line.match(/^(sof|dsof)\s+<([^>]+)>\s*@=\s*(.+?):?$/);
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

function compileEletemon() {
  try {
    const raw = document.getElementById('source').value;
    const clean = stripComments(raw);

    const ctx = {
      boardName: 'Arduino_UNO_r3',
      usesBoard: false,
      usesHold: false,
      pins: { led: {}, rgb_led: {}, butn: {} },
      rgbColors: {},
      vars: {},
      macros: new Array()
    };

    const pinRegex = /PIN\[([a-zA-Z_]+):([0-9]+)\]\s*=\s*([0-9]+)\s*:?/g;
    let match;
    while ((match = pinRegex.exec(clean)) !== null) {
      const type = match.at(1);
      const idx = parseInt(match.at(2), 10);
      const pin = parseInt(match.at(3), 10);
      if (!ctx.pins[type]) ctx.pins[type] = {};
      ctx.pins[type][idx] = pin;
    }

    const rgbRegex = /COLOR;PIN\[rgb_led:([0-9]+)\]\s*=\s*color\.rgb\(\s*([0-9]+)\s*,\s*([0-9]+)\s*,\s*([0-9]+)\s*\)\s*;\s*([0-9]+)\s*:?/g;
    while ((match = rgbRegex.exec(clean)) !== null) {
      const idx = parseInt(match.at(1), 10);
      ctx.pins.rgb_led[idx] = parseInt(match.at(5), 10);
      ctx.rgbColors[idx] = match.at(2) + ', ' + match.at(3) + ', ' + match.at(4);
    }

    const varRegex = /\*([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([0-9]+)(?:;([0-9]+))?/g;
    while ((match = varRegex.exec(clean)) !== null) {
      const name = match.at(1);
      const vMin = parseInt(match.at(2), 10);
      const vMax = match.at(3) !== undefined ? parseInt(match.at(3), 10) : vMin;
      ctx.vars[name] = { min: vMin, max: vMax };
    }

    const repRegex = /rep\(\s*([a-zA-Z_]+)\[\*([a-zA-Z_]+):([0-9]+)\]\s*,\s*'[^']+'\s*,\s*COMMAND\s*\{([\s\S]*?)\}\s*n\s*=\s*([a-zA-Z0-9_]+)\s*\)/g;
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

    const cycleMatch = clean.match(/Cycle\s*\{([\s\S]*)\}/i);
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
        if (trimmed === '_:' || trimmed === '_' || trimmed === 'gsof:' || trimmed === 'gsof' || trimmed.startsWith('dsof ')) {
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
    const rgbArr = buildPinArray('rgb_led', ctx.pins.rgb_led);
    const butnArr = buildPinArray('butn', ctx.pins.butn);

    const varDecls = Object.entries(ctx.vars)
      .map(function(entry) { return 'int ' + entry.at(0) + ' = ' + entry.at(1).min + ';'; })
      .join('\n');

    const lines = new Array();
    lines.push('// Сгенерировано компилятором ELETEMON Studio v1.3 (.etmn)');
    lines.push('#include <Arduino.h>');
    lines.push('');

    if (ctx.usesBoard) {
      lines.push('String BOARD_NAME = "' + ctx.boardName + '";');
      lines.push('');
    }

    if (ledArr.code) lines.push(ledArr.code);
    if (rgbArr.code) lines.push(rgbArr.code);
    if (butnArr.code) lines.push(butnArr.code);
    if (ledArr.code || rgbArr.code || butnArr.code) lines.push('');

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
if (rgbArr.maxIdx > 0) lines.push('  for (int i = 1; i <= ' + rgbArr.maxIdx + '; i++) pinMode(rgb_ledPins[i], OUTPUT);');
if (butnArr.maxIdx > 0) lines.push('  for (int i = 1; i <= ' + butnArr.maxIdx + '; i++) pinMode(butnPins[i], INPUT_PULLUP);');
lines.push('}');
lines.push('');
lines.push('void loop() {');
lines.push(loopBody);
lines.push('}');
document.getElementById('output').value = lines.join('\n');
document.getElementById('status').textContent = 'Компиляция прошла успешно! Код готов.';
} catch (err) {
document.getElementById('status').textContent = 'Ошибка компиляции: ' + err.message;
}
}
function loadExample() {
document.getElementById('source').value = DEFAULT_CODE;
compileEletemon();
}
function copyCode() {
const out = document.getElementById('output');
out.select();
document.execCommand('copy');
document.getElementById('status').textContent = 'Скетч Arduino C++ скопирован в буфер обмена!';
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
document.getElementById('btn-download').addEventListener('click', downloadEtmn);
document.getElementById('btn-open').addEventListener('click', function() {
document.getElementById('file-input').click();
});
document.getElementById('file-input').addEventListener('change', openEtmnFile);
document.getElementById('btn-reset').addEventListener('click', loadExample);
loadExample();
