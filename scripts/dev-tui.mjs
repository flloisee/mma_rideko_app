// Combined TUI for Expo (Metro) and the RideKo LAN WebSocket relay.
//
//   npm start [-- <expo start args>]
//
// Dependency-free Node ESM. Gives Expo a real PTY via python3 stdlib on POSIX
// so the QR code and interactive shortcuts (i, a, w, r, ?) work; falls back to
// piped stdio if python3 is unavailable.
// shortcut: PTY bridge uses python3 stdlib; install node-pty if Windows PTY support is needed.

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { request } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EXPO_BIN = resolve(ROOT, 'node_modules/.bin', process.platform === 'win32' ? 'expo.cmd' : 'expo');
const SERVER_SCRIPT = resolve(ROOT, 'scripts/rideko-server.mjs');
const WS_PORT = Number(process.env.PORT || 8787);
const MAX_LINES = 1000;

// --- ANSI helpers & line buffer --------------------------------------------

const OSC_RE = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const CSI_RE = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;
const ESC2_RE = /\x1b[@-Z\\-_]/g;
const SGR_TOKEN_RE = /(\x1b\[[0-9;]*m)/g;

function stripAnsi(text) {
  return text.replace(OSC_RE, '').replace(CSI_RE, '').replace(ESC2_RE, '');
}

function keepSgrOnly(text) {
  return text
    .replace(OSC_RE, '')
    .replace(CSI_RE, (m) => (m.endsWith('m') ? m : ''))
    .replace(ESC2_RE, '');
}

function fitAnsi(text, width) {
  if (width <= 0) return '';
  const clean = text.replace(/\t/g, '  ');
  let out = '';
  let vis = 0;
  let hasSgr = false;

  for (const part of clean.split(SGR_TOKEN_RE)) {
    if (!part) continue;
    if (part.startsWith('\x1b[')) {
      if (vis < width) {
        out += part;
        hasSgr = true;
      }
      continue;
    }
    for (const ch of part) {
      if (vis >= width) break;
      out += ch;
      vis++;
    }
    if (vis >= width) break;
  }

  if (hasSgr) out += '\x1b[0m';
  if (vis < width) out += ' '.repeat(width - vis);
  return out;
}

function createPane(id, title) {
  return {
    id,
    title,
    lines: [''],
    scroll: 0, // 0 = pinned to bottom; >0 = lines above bottom
    status: 'starting', // starting | running | stopped
    exitCode: null,
    child: null,
    usePty: false,
  };
}

function appendOutput(pane, raw) {
  const normalized = raw.replace(/\r\n/g, '\n');
  let added = 0;

  // Treat clear-line (\x1b[2K / \x1b[K) before text like a carriage return.
  const segments = normalized.split(/(\n|\r|\x1b\[2?K)/);
  for (const seg of segments) {
    if (!seg) continue;
    if (seg === '\n') {
      pane.lines.push('');
      added++;
    } else if (seg === '\r' || seg === '\x1b[2K' || seg === '\x1b[K') {
      pane.lines[pane.lines.length - 1] = '';
    } else {
      const cleaned = keepSgrOnly(seg);
      if (cleaned) pane.lines[pane.lines.length - 1] += cleaned;
    }
  }

  if (pane.lines.length > MAX_LINES) {
    pane.lines.splice(0, pane.lines.length - MAX_LINES);
  }
  if (pane.scroll > 0 && added > 0) {
    pane.scroll = Math.min(pane.scroll + added, Math.max(0, pane.lines.length - 1));
  }
}

function visibleLines(pane) {
  // Hide trailing empty slot unless it is the only line.
  const len = pane.lines.length;
  return len > 1 && pane.lines[len - 1] === '' ? pane.lines.slice(0, -1) : pane.lines;
}

// --- self-check (`node scripts/dev-tui.mjs --check`) -----------------------

if (process.argv.includes('--check')) {
  assert.equal(stripAnsi('\x1b[32mhello\x1b[0m'), 'hello');
  assert.equal(keepSgrOnly('\x1b[2J\x1b[31mred\x1b[0m'), '\x1b[31mred\x1b[0m');
  assert.equal(stripAnsi(fitAnsi('\x1b[32mabcdef\x1b[0m', 4)), 'abcd');
  assert.equal(fitAnsi('\x1b[32mhi', 4), '\x1b[32mhi\x1b[0m  ');

  const p = createPane('test', 'Test');
  appendOutput(p, 'line1\r\nprogress 10%\rprogress 100%\nline3\n');
  assert.deepEqual(visibleLines(p), ['line1', 'progress 100%', 'line3']);

  p.scroll = 1;
  appendOutput(p, 'line4\n');
  assert.equal(p.scroll, 2);

  console.log('dev-tui self-check passed');
  process.exit(0);
}

// --- PTY bridge for Expo ---------------------------------------------------

const PY_PTY_BRIDGE = `
import fcntl, os, pty, select, signal, struct, subprocess, sys, termios

cols, rows = int(sys.argv[1]), int(sys.argv[2])
cmd = sys.argv[3:]
m, s = pty.openpty()
fcntl.ioctl(s, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
p = subprocess.Popen(cmd, stdin=s, stdout=s, stderr=s, start_new_session=True, close_fds=True)
os.close(s)

def stop(*_):
    try:
        os.killpg(p.pid, signal.SIGINT)
    except OSError:
        pass

signal.signal(signal.SIGTERM, stop)
signal.signal(signal.SIGINT, stop)

stdin_fd = sys.stdin.fileno()
stdout_fd = sys.stdout.fileno()
stdin_open = True

try:
    while True:
        fds = [m] + ([stdin_fd] if stdin_open else [])
        r, _, _ = select.select(fds, [], [], 0.2)
        if m in r:
            try:
                data = os.read(m, 4096)
            except OSError:
                break
            if not data:
                break
            os.write(stdout_fd, data)
        if stdin_fd in r:
            data = os.read(stdin_fd, 1024)
            if not data:
                stdin_open = False
                stop()
            else:
                os.write(m, data)
        if p.poll() is not None:
            while select.select([m], [], [], 0.05)[0]:
                try:
                    data = os.read(m, 4096)
                    if not data:
                        break
                    os.write(stdout_fd, data)
                except OSError:
                    break
            break
finally:
    if p.poll() is None:
        try:
            os.killpg(p.pid, signal.SIGTERM)
        except OSError:
            pass
        try:
            p.wait(timeout=3)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(p.pid, signal.SIGKILL)
            except OSError:
                pass
    try:
        os.close(m)
    except OSError:
        pass
sys.exit(p.returncode if p.returncode is not None else 0)
`;

const HAS_PYTHON3 =
  process.platform !== 'win32' &&
  spawnSync('python3', ['-c', 'import pty'], { stdio: 'ignore' }).status === 0;

// --- process & state management --------------------------------------------

const expoArgs = process.argv.slice(2);
const isTty = Boolean(process.stdout.isTTY && process.stdin.isTTY);

const expoPane = createPane('expo', 'Expo');
const wsPane = createPane('ws', 'WS Server');

let layout = 'split'; // split | expo | ws
let focus = 'expo'; // expo | ws
let metroUrl = '';
let wsUrl = `ws://localhost:${WS_PORT}`;
let wsMeta = { clients: 0, status: 'idle', ride: null, booking: null };
let shuttingDown = false;
let renderTimer = null;

function startExpo() {
  stopChild(expoPane);
  expoPane.status = 'starting';
  expoPane.exitCode = null;
  metroUrl = '';

  const env = { ...process.env, FORCE_COLOR: '1', TERM: process.env.TERM || 'xterm-256color' };
  const cols = Math.max(40, Math.floor((process.stdout.columns || 120) * 0.6) - 4);
  const rows = Math.max(20, (process.stdout.rows || 36) - 6);

  let child;
  if (HAS_PYTHON3 && isTty) {
    expoPane.usePty = true;
    child = spawn('python3', ['-u', '-c', PY_PTY_BRIDGE, String(cols), String(rows), EXPO_BIN, 'start', ...expoArgs], {
      cwd: ROOT,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } else {
    expoPane.usePty = false;
    child = spawn(EXPO_BIN, ['start', ...expoArgs], {
      cwd: ROOT,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  }

  expoPane.child = child;
  const onData = (buf) => {
    const text = buf.toString('utf8');
    const plain = stripAnsi(text);
    const expMatch = plain.match(/exp:\/\/[^\s]+/);
    if (expMatch) {
      metroUrl = expMatch[0];
      expoPane.status = 'running';
    } else if (/Waiting on http:\/\/[^\s]+/.test(plain)) {
      const m = plain.match(/http:\/\/[^\s]+/);
      if (m && !metroUrl) metroUrl = m[0];
      expoPane.status = 'running';
    }

    if (isTty) {
      appendOutput(expoPane, text);
      scheduleRender();
    } else {
      prefixWrite('expo', text);
    }
  };

  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('exit', (code) => {
    if (expoPane.child !== child) return;
    expoPane.child = null;
    expoPane.status = 'stopped';
    expoPane.exitCode = code;
    if (isTty) {
      appendOutput(expoPane, `\n\x1b[33m[expo exited with code ${code ?? 'signal'} — press Ctrl+R to restart]\x1b[0m\n`);
      scheduleRender();
    }
  });
}

function startWs() {
  stopChild(wsPane);
  wsPane.status = 'starting';
  wsPane.exitCode = null;

  const child = spawn(process.execPath, [SERVER_SCRIPT], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(WS_PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  wsPane.child = child;
  const onData = (buf) => {
    const text = buf.toString('utf8');
    const plain = stripAnsi(text);
    if (plain.includes('RideKo LAN server on port')) wsPane.status = 'running';
    const urlMatch = plain.match(/ws:\/\/[^\s]+/);
    if (urlMatch) wsUrl = urlMatch[0];

    if (isTty) {
      appendOutput(wsPane, text);
      scheduleRender();
    } else {
      prefixWrite('ws', text);
    }
  };

  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('exit', (code) => {
    if (wsPane.child !== child) return;
    wsPane.child = null;
    wsPane.status = 'stopped';
    wsPane.exitCode = code;
    if (isTty) {
      appendOutput(wsPane, `\n\x1b[33m[ws server exited with code ${code ?? 'signal'} — press Ctrl+R to restart]\x1b[0m\n`);
      scheduleRender();
    }
  });
}

function stopChild(pane) {
  const child = pane.child;
  if (!child) return;
  pane.child = null;
  try {
    child.kill('SIGTERM');
  } catch {
    // Already exited.
  }
}

function prefixWrite(tag, chunk) {
  const color = tag === 'expo' ? '\x1b[36m' : '\x1b[32m';
  for (const line of chunk.split(/\r?\n/)) {
    if (line.length > 0) process.stdout.write(`${color}[${tag}]\x1b[0m ${line}\n`);
  }
}

function pollWsState() {
  if (wsPane.status !== 'running' || shuttingDown) return;
  const req = request({ hostname: '127.0.0.1', port: WS_PORT, path: '/', timeout: 500 }, (res) => {
    let body = '';
    res.setEncoding('utf8');
    res.on('data', (c) => (body += c));
    res.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        wsMeta = {
          clients: Number(parsed.clients) || 0,
          status: parsed.status || 'idle',
          ride: parsed.ride || null,
          booking: parsed.booking || null,
        };
        scheduleRender();
      } catch {
        // Ignore transient parse errors.
      }
    });
  });
  req.on('error', () => {});
  req.on('timeout', () => req.destroy());
  req.end();
}

// --- TUI renderer ----------------------------------------------------------

const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  bgBar: '\x1b[48;5;236m',
  bgPill: '\x1b[48;5;30m',
  white: '\x1b[97m',
};

function statusDot(status) {
  if (status === 'running') return `${C.green}●${C.reset}`;
  if (status === 'starting') return `${C.yellow}◐${C.reset}`;
  return `${C.red}○${C.reset}`;
}

function renderPaneLines(pane, width, height, focused) {
  const innerW = Math.max(1, width - 2);
  const innerH = Math.max(1, height - 2);
  const borderColor = focused ? C.cyan : C.dim;
  const lines = visibleLines(pane);
  const maxScroll = Math.max(0, lines.length - innerH);
  pane.scroll = Math.min(pane.scroll, maxScroll);

  const end = lines.length - pane.scroll;
  const start = Math.max(0, end - innerH);
  const slice = lines.slice(start, end);

  const scrollTag = pane.scroll > 0 ? ` ${C.yellow}+${pane.scroll}${C.reset}` : '';
  const extra =
    pane.id === 'ws'
      ? ` ${C.dim}${wsMeta.clients} online · ${wsMeta.status}${wsMeta.ride ? `/${wsMeta.ride}` : ''}${C.reset}`
      : metroUrl
        ? ` ${C.dim}${metroUrl}${C.reset}`
        : '';
  const titleText = ` ${statusDot(pane.status)} ${focused ? C.bold : ''}${pane.title}${C.reset}${extra}${scrollTag} `;
  const titleVis = stripAnsi(titleText).length;
  const topFill = Math.max(0, innerW - titleVis);
  const top = `${borderColor}┌${C.reset}${fitAnsi(titleText, Math.min(innerW, titleVis))}${borderColor}${'─'.repeat(topFill)}┐${C.reset}`;
  const bottom = `${borderColor}└${'─'.repeat(innerW)}┘${C.reset}`;

  const out = [top];
  for (let i = 0; i < innerH; i++) {
    const content = slice[i] ?? '';
    out.push(`${borderColor}│${C.reset}${fitAnsi(content, innerW)}${borderColor}│${C.reset}`);
  }
  out.push(bottom);
  return out;
}

function pill(key, label, active) {
  return active
    ? `${C.bgPill}${C.white}${C.bold} ${key}:${label} ${C.reset}`
    : `${C.dim} ${key}:${label} ${C.reset}`;
}

function render() {
  renderTimer = null;
  if (!isTty || shuttingDown) return;

  const cols = Math.max(40, process.stdout.columns || 100);
  const rows = Math.max(12, process.stdout.rows || 30);

  const header1 =
    `${C.bgBar}${C.bold}${C.white} RideKo ${C.reset}${C.bgBar} ` +
    `${pill('1', 'Split', layout === 'split')}${C.bgBar} ` +
    `${pill('2', 'Expo', layout === 'expo')}${C.bgBar} ` +
    `${pill('3', 'WS', layout === 'ws')}${C.bgBar}  ` +
    `${statusDot(expoPane.status)}${C.bgBar} Expo ${metroUrl || expoPane.status}  ` +
    `${statusDot(wsPane.status)}${C.bgBar} WS ${wsUrl}`;

  const bookingInfo = wsMeta.booking?.passenger
    ? ` · ${wsMeta.booking.passenger}${wsMeta.booking.fare ? ` ₱${wsMeta.booking.fare}` : ''}`
    : '';
  const header2 =
    `${C.dim}  WS: ${wsMeta.clients} connected · ${wsMeta.status}${wsMeta.ride ? ` (${wsMeta.ride})` : ''}${bookingInfo}` +
    (expoPane.usePty ? '  |  Expo keys active when Expo pane is focused (i/a/w/r/?)' : '') +
    C.reset;

  const bodyH = Math.max(6, rows - 3);
  let bodyLines = [];

  if (layout === 'expo') {
    bodyLines = renderPaneLines(expoPane, cols, bodyH, true);
  } else if (layout === 'ws') {
    bodyLines = renderPaneLines(wsPane, cols, bodyH, true);
  } else if (cols >= 100) {
    const leftW = Math.floor(cols * 0.62);
    const rightW = cols - leftW;
    const left = renderPaneLines(expoPane, leftW, bodyH, focus === 'expo');
    const right = renderPaneLines(wsPane, rightW, bodyH, focus === 'ws');
    bodyLines = left.map((line, i) => line + (right[i] ?? ''));
  } else {
    const topH = Math.max(3, Math.floor(bodyH * 0.65));
    const botH = Math.max(3, bodyH - topH);
    bodyLines = [
      ...renderPaneLines(expoPane, cols, topH, focus === 'expo'),
      ...renderPaneLines(wsPane, cols, botH, focus === 'ws'),
    ];
  }

  const footer =
    `${C.bgBar} ${C.bold}Tab${C.reset}${C.bgBar}:focus ` +
    `${C.bold}1/2/3${C.reset}${C.bgBar}:view ` +
    `${C.bold}↑↓/PgUp/PgDn${C.reset}${C.bgBar}:scroll ` +
    `${C.bold}Ctrl+R${C.reset}${C.bgBar}:restart ` +
    `${C.bold}Ctrl+L${C.reset}${C.bgBar}:clear ` +
    `${C.bold}q${C.reset}${C.bgBar}:quit`;

  const screen =
    '\x1b[H' +
    [
      fitAnsi(header1, cols) + C.reset,
      fitAnsi(header2, cols),
      ...bodyLines,
      fitAnsi(footer, cols) + C.reset,
    ].join('\n');

  process.stdout.write(screen);
}

function scheduleRender() {
  if (!isTty || renderTimer || shuttingDown) return;
  renderTimer = setTimeout(render, 33);
}

// --- keyboard handling -----------------------------------------------------

function activePane() {
  if (layout === 'expo') return expoPane;
  if (layout === 'ws') return wsPane;
  return focus === 'expo' ? expoPane : wsPane;
}

function scrollActive(delta) {
  const pane = activePane();
  pane.scroll = Math.max(0, pane.scroll + delta);
  render();
}

function onKey(buf) {
  const s = buf.toString('utf8');

  // Ctrl+C or 'q' quits cleanly.
  if (s === '\x03' || s === 'q') {
    shutdown(0);
    return;
  }

  // Tab switches focus in split mode.
  if (s === '\t') {
    if (layout === 'split') focus = focus === 'expo' ? 'ws' : 'expo';
    else layout = layout === 'expo' ? 'ws' : 'expo';
    render();
    return;
  }

  if (s === '1') {
    layout = 'split';
    render();
    return;
  }
  if (s === '2') {
    layout = 'expo';
    focus = 'expo';
    render();
    return;
  }
  if (s === '3') {
    layout = 'ws';
    focus = 'ws';
    render();
    return;
  }

  // Ctrl+R restarts the focused service.
  if (s === '\x12') {
    if (activePane().id === 'expo') startExpo();
    else startWs();
    render();
    return;
  }

  // Ctrl+L clears the focused pane.
  if (s === '\x0c') {
    const p = activePane();
    p.lines = [''];
    p.scroll = 0;
    render();
    return;
  }

  // Scroll keys: Up, Down, PgUp, PgDn, End.
  if (s === '\x1b[A') return scrollActive(1);
  if (s === '\x1b[B') return scrollActive(-1);
  if (s === '\x1b[5~') return scrollActive(10);
  if (s === '\x1b[6~') return scrollActive(-10);
  if (s === '\x1b[F' || s === '\x1bOF') {
    activePane().scroll = 0;
    render();
    return;
  }

  // Forward remaining keys (i, a, w, r, m, j, s, c, ?, Enter) to Expo PTY.
  if (activePane().id === 'expo' && expoPane.child?.stdin?.writable) {
    expoPane.child.stdin.write(buf);
  }
}

// --- lifecycle -------------------------------------------------------------

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (renderTimer) clearTimeout(renderTimer);
  clearInterval(pollTimer);

  if (isTty) {
    try {
      process.stdin.setRawMode(false);
    } catch {
      // Ignore if already restored.
    }
    process.stdin.pause();
    process.stdout.write('\x1b[?25h\x1b[?1049l');
  }

  stopChild(expoPane);
  stopChild(wsPane);

  // Give children a moment to release ports, then exit.
  setTimeout(() => process.exit(code), 350).unref();
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
process.on('uncaughtException', (err) => {
  shutdown(1);
  console.error(err);
});

if (isTty) {
  process.stdout.write('\x1b[?1049h\x1b[?25l');
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.on('data', onKey);
  process.stdout.on('resize', render);
}

const pollTimer = setInterval(pollWsState, 1000);
pollTimer.unref();

startWs();
startExpo();
if (isTty) render();
