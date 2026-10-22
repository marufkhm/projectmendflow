/**
 * Desktop shell comfort — computed padding smoke (no auth).
 * Grind companion: exit 0 when every nav view has min padding under shell.
 */
import { chromium } from 'playwright';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = 8765;
const BASE = `http://127.0.0.1:${PORT}/`;

function startServer() {
  return new Promise((resolve, reject) => {
    const proc = spawn('php', ['-S', `127.0.0.1:${PORT}`, '-t', ROOT], {
      cwd: ROOT,
      stdio: 'ignore',
    });
    proc.on('error', reject);
    setTimeout(() => resolve(proc), 400);
  });
}

const VIEWS = [
  { id: 'workspaceView', minPad: 20, note: 'feed main' },
  { id: 'internshipsView', minPad: 24, note: 'career' },
  { id: 'growthView', minPad: 24, note: 'growth' },
  { id: 'coursesView', minPad: 24, note: 'courses' },
  { id: 'eventsView', minPad: 24, note: 'events' },
  { id: 'ideasView', minPad: 24, note: 'ideas' },
  { id: 'connectView', minPad: 24, note: 'network' },
  { id: 'chatsView', minPad: 0, note: 'chats (msg-view border box)' },
  { id: 'projectsView', minPad: 0, note: 'projects flex' },
  { id: 'clientProfileView', minPad: 0, note: 'profile root' },
];

const MIN_CHATS_HEIGHT = 400;
const MIN_PROJECTS_GAP = 20;

async function main() {
  const server = await startServer();
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(BASE, { waitUntil: 'networkidle', timeout: 120000 });

  await page.evaluate(() => {
    document.body.classList.add('mf-desktop-shell-nav', 'mf-app-active');
    document.documentElement.setAttribute('data-theme', 'light');
    const shell = document.getElementById('appShell');
    if (shell) shell.classList.remove('is-hidden');
  });

  let failed = 0;
  for (const v of VIEWS) {
    await page.evaluate((viewId) => {
      document.querySelectorAll('.app-view').forEach((el) => {
        el.classList.add('is-hidden');
        el.classList.remove('app-view-active');
      });
      const el = document.getElementById(viewId);
      if (!el) return;
      el.classList.remove('is-hidden');
      el.classList.add('app-view-active');
    }, v.id);

    const metrics = await page.evaluate(({ viewId, minPad }) => {
      const el = document.getElementById(viewId);
      if (!el) return { missing: true };
      const st = getComputedStyle(el);
      const pad =
        parseFloat(st.paddingTop) +
        parseFloat(st.paddingBottom) +
        parseFloat(st.paddingLeft) +
        parseFloat(st.paddingRight);
      return {
        missing: false,
        pad,
        padTop: parseFloat(st.paddingTop),
        display: st.display,
        width: el.getBoundingClientRect().width,
      };
    }, { viewId: v.id, minPad: v.minPad });

    if (metrics.missing) {
      console.log('FAIL:', v.note, '— missing #' + v.id);
      failed++;
      continue;
    }

    if (v.id === 'chatsView') {
      const chat = await page.evaluate(() => {
        const el = document.getElementById('chatsView');
        if (!el) return null;
        const st = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return {
          display: st.display,
          width: rect.width,
          maxWidth: st.maxWidth,
          gridCols: st.gridTemplateColumns,
        };
      });
      const ok = chat && chat.display === 'grid' && chat.maxWidth.includes('1180');
      if (!ok) {
        console.log('FAIL:', v.note, chat);
        failed++;
      } else console.log('OK:  ', v.note, `(grid, max=${chat.maxWidth})`);
      continue;
    }

    if (v.id === 'projectsView') {
      const gap = await page.evaluate(() => {
        const el = document.getElementById('projectsView');
        return el ? parseFloat(getComputedStyle(el).gap) || 0 : 0;
      });
      if (gap < MIN_PROJECTS_GAP) {
        console.log('FAIL:', v.note, '— gap', gap);
        failed++;
      } else console.log('OK:  ', v.note, `(gap=${gap})`);
      continue;
    }

    if (v.id === 'clientProfileView') {
      const prof = await page.evaluate(() => {
        const el = document.getElementById('clientProfileView');
        if (!el) return null;
        return {
          maxWidth: getComputedStyle(el).maxWidth,
          padBottom: getComputedStyle(el).paddingBottom,
        };
      });
      const ok = prof && prof.maxWidth.includes('1120') && parseFloat(prof.padBottom) >= 30;
      if (!ok) {
        console.log('FAIL:', v.note, prof);
        failed++;
      } else console.log('OK:  ', v.note, `(max=${prof.maxWidth})`);
      continue;
    }

    const totalPad = metrics.pad;
    if (v.id === 'workspaceView') {
      const mainPad = await page.evaluate(() => {
        const el = document.querySelector('.composer-feed-card');
        if (!el) return 0;
        return parseFloat(getComputedStyle(el).paddingTop);
      });
      if (mainPad < 20) {
        console.log('FAIL:', v.note, '— composer padding', mainPad);
        failed++;
      } else console.log('OK:  ', v.note, `(composer padTop=${mainPad})`);
      continue;
    }

    if (totalPad < v.minPad && metrics.padTop < 20) {
      console.log('FAIL:', v.note, '— padding too tight', metrics);
      failed++;
    } else {
      console.log('OK:  ', v.note, `(pad≈${Math.round(totalPad)}, top=${metrics.padTop})`);
    }
  }

  const pageShellPad = await page.evaluate(() => {
    const el = document.querySelector('.page-shell');
    if (!el) return 0;
    return parseFloat(getComputedStyle(el).paddingTop);
  });
  if (pageShellPad < 20) {
    console.log('FAIL: page-shell paddingTop', pageShellPad);
    failed++;
  } else {
    console.log('OK:   page-shell paddingTop', pageShellPad);
  }

  await browser.close();
  server.kill('SIGTERM');
  if (failed) {
    console.log('=== playwright comfort: FAILED ===', failed);
    process.exit(1);
  }
  console.log('=== playwright comfort: PASSED ===');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
