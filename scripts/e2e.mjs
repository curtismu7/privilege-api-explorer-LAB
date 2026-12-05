#!/usr/bin/env node
// Real-browser run of the BUILT app against the in-process mock console only. No real console is contacted: the server
// runs under the shipped netguard (any non-loopback attempt is recorded; a test and this script assert zero attempts),
// and every browser request is checked. Screenshots go to .data/e2e-screenshots (git-ignored).
//   npm run build && node scripts/e2e.mjs        (E2E_PORT, default 7814)
import AxeBuilder from '@axe-core/playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(root, '.data', 'e2e-screenshots');
const port = Number(process.env.E2E_PORT) || 7814;
const base = `http://localhost:${port}`;
let failures = 0;
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures++; };

if (!fs.existsSync(path.join(root, 'web', 'dist', 'index.html'))) { console.error('Run `npm run build` first.'); process.exit(2); }
fs.mkdirSync(shots, { recursive: true });
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'privilege-explorer-e2e-'));
const server = spawn(process.execPath, ['server/src/index.js'], {
  env: { ...process.env, PORT: String(port), PAE_DATA_DIR: dataDir, PRIVILEGE_EXPLORER_MODE: 'mock', SHELF_URL: 'https://shelf.example:8443/' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const serverErr = [];
server.stderr.on('data', (d) => serverErr.push(String(d)));
const waitReady = async () => {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`${base.replace('localhost', '127.0.0.1')}/api/health`); if (r.ok) return true; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
};
check(await waitReady(), 'the server comes up on the loopback port');

const executablePath = process.env.E2E_CHROMIUM || undefined;
const browser = await chromium.launch({ executablePath });
const context = await browser.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
const page = await context.newPage();
const offHost = [];
const postmanRequests = [];
page.on('request', (req) => {
  try {
    const url = new URL(req.url());
    if (['127.0.0.1', 'localhost'].includes(url.hostname)) return;
    if (url.origin === 'https://raw.githubusercontent.com') postmanRequests.push(req.url());
    else offHost.push(req.url());
  } catch { /* keep going */ }
});
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
const shot = (name) => page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true });
const openSheet = async () => {
  await page.getByTestId('menu-button').click();
  await page.getByTestId('menu-sheet').waitFor();
  await page.getByTestId('menu-button').evaluate((el) => el.blur());
};
const openView = async () => {
  if (page.viewportSize().width < 940) await openSheet();
  else await page.getByTestId('view-menu').click();
};
const viewControl = (name) => page.getByTestId(`${page.viewportSize().width < 940 ? 'sheet' : 'view'}-${name}`);
const theme = async (name) => { await openView(); await viewControl(`theme-${name}`).click(); };
const destination = async (name) => {
  if (name === 'help') {
    if (await page.getByTestId('help-link').isVisible()) await page.getByTestId('help-link').click();
    else { await openSheet(); await page.getByRole('link', { name: 'Help', exact: true }).click(); }
  } else if (page.viewportSize().width >= 940) await page.getByTestId(`page-${name}`).click();
  else { await openSheet(); await page.getByTestId(`sheet-page-${name}`).click(); }
  await page.locator(`[role="tabpanel"][aria-labelledby="panel-${name}-label"]`).waitFor();
};
const operation = async (method, pathName) => {
  await page.getByTestId('method-filter').selectOption(method);
  const card = page.getByTestId('op-card').filter({ has: page.getByRole('button', { name: `${method} ${pathName}`, exact: true }) });
  await card.getByTestId('op-open').click();
  for (const name of ['ObjectMeta.Namespace']) {
    const field = page.getByTestId(`param-${name}`);
    if (await field.count()) await field.fill('default');
  }
  return card;
};
const layout = async (name) => {
  const size = await page.evaluate(() => ({ header: document.querySelector('.shell-bar').getBoundingClientRect().height, overflow: document.documentElement.scrollWidth > innerWidth, ids: [...document.querySelectorAll('[id]')].map((el) => el.id) }));
  check(size.header <= 64, `${name}: closed header is at most 64px (${size.header.toFixed(1)})`);
  check(!size.overflow, `${name}: no horizontal page overflow`);
  check(size.ids.length === new Set(size.ids).size, `${name}: no duplicate element IDs`);
  if (name.startsWith('audit-')) {
    const phone = page.viewportSize().width < 600;
    check(await page.getByTestId('mode-seg').isVisible() === !phone, `${name}: Mode belongs to ${phone ? 'the sheet' : 'the bar'}`);
  }
  await shot(name);
};
const accessibility = async (name) => {
  const axe = await new AxeBuilder({ page }).analyze();
  const bad = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  check(bad.length === 0, `${name} axe: no serious/critical violations (${bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join('; ')}`).join(' | ') || 'clean'})`);
  return bad.map((v) => v.id);
};

try {
  const mark = { status: 'verified', label: 'Verified', note: 'Local browser fixture: mock checks only.', updatedAt: '2026-12-04', source: 'test' };
  await page.route('**/api/shelf', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ shelfUrl: `${base}/shelf`, demos: [{ id: 'privilege-api-explorer', verification: mark }] }) }));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.getByTestId('mode-modal').waitFor();
  check((await page.getByTestId('mode-modal').getAttribute('data-mode')) === 'mock' && (await page.getByTestId('mode-modal').textContent()).includes('MOCK'), 'the modal says MOCK on load');
  check((await page.getByTestId('banner').count()) === 0 && (await page.locator('main > .banner').count()) === 0, 'no old simulation banner');
  check((await page.getByRole('heading', { name: 'Explorer', exact: true }).count()) === 1 && (await page.getByTestId('search').count()) === 0, 'the empty state asks for a connection');
  await shot('empty-1600-light');
  await page.getByTestId('mode-modal-ok').click();
  await page.getByTestId('version').click();
  check((await page.getByTestId('release-notes').textContent()).includes('Version 0.1.0'), 'desktop Version opens the About dialog from the production bundle');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 900, height: 950 });
  await openSheet();
  await page.getByRole('button', { name: '0.1.0', exact: true }).click();
  check((await page.getByTestId('release-notes').textContent()).includes('Version 0.1.0'), 'compact Version opens the About dialog from the production bundle');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.waitForFunction(() => [...document.querySelectorAll('a')].some((el) => el.id === 'page-explorer') && document.querySelector('#panel-explorer-label'));
  await page.getByTestId('page-connections').focus();
  await page.setViewportSize({ width: 900, height: 950 });
  await page.getByTestId('menu-button').evaluate((el) => new Promise((resolve) => { const deadline = performance.now() + 2000; const verify = () => { if (el === document.activeElement) return resolve(true); if (performance.now() >= deadline) return resolve(false); requestAnimationFrame(verify); }; verify(); })).then((ok) => check(ok, 'a direct desktop-to-compact resize restores Menu focus'));
  await page.setViewportSize({ width: 1600, height: 950 });

  check((await page.getByTestId('mode-modal').count()) === 0, 'Got it closes the modal');
  await page.reload({ waitUntil: 'networkidle' });
  check((await page.getByTestId('mode-modal').count()) === 0, 'a reload in the same session does not show the modal again');
  check((await page.getByTestId('mode').textContent()) === 'Mode: mock', 'the shown mode is Mock');
  check(await page.getByTestId('mode-real').getAttribute('aria-disabled') === 'true' && (await page.getByTestId('mode-real').getAttribute('title') || '').includes('Real is refused'), 'Real is visibly locked with the owner-only refusal');
  check(await page.getByTestId('mode-real').evaluate((el) => {
    const [hr, hg, hb] = getComputedStyle(document.querySelector('.shell-bar')).backgroundColor.match(/[\d.]+/g).map(Number);
    const [r, g, b] = getComputedStyle(el).color.match(/[\d.]+/g).map(Number);
    const luminance = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const text = 0.2126 * luminance(r) + 0.7152 * luminance(g) + 0.0722 * luminance(b);
    const back = 0.2126 * luminance(hr) + 0.7152 * luminance(hg) + 0.0722 * luminance(hb);
    return (Math.max(text, back) + 0.05) / (Math.min(text, back) + 0.05) >= 3;
  }), 'locked Real text has at least 3:1 contrast against the dark bar');
  check(await page.locator('.top-menu__extra .verify__badge').textContent() === 'Verified', 'the shelf Verify mark appears in the bar');

  await destination('help');
  check((await page.getByRole('heading', { name: 'Help: configure the Privilege side' }).count()) === 1, 'Help opens in the app');
  check(await page.locator('[role="tab"][aria-selected="true"]').count() === 0 && await page.locator('[role="tabpanel"] h1').textContent() === 'Help: configure the Privilege side', 'Help has a named panel and no falsely selected destination tab');
  check(await page.locator('[role="tab"][aria-selected="true"]').evaluateAll((tabs) => tabs.every((tab) => document.getElementById(tab.getAttribute('aria-controls')))), 'every selected destination tab references an existing panel');
  await page.getByTestId('talk-track-toggle').click();
  await page.getByTestId('talk-track-dialog').waitFor();
  check((await page.getByTestId('talk-track').textContent()).length > 20, 'Talk track opens beside the page');
  await page.keyboard.press('Escape');
  check((await page.getByTestId('talk-track-dialog').count()) === 0, 'Escape closes Talk track');
  await page.getByTestId('view-menu').click();
  await viewControl('theme-dark').click();
  check(await page.evaluate(() => document.documentElement.dataset.theme === 'dark' && localStorage.getItem('pae.theme') === 'dark'), 'Dark View selection updates and persists the theme');
  await viewControl('font-L').click();
  check(await viewControl('font-L').getAttribute('aria-pressed') === 'true' && await page.evaluate(() => document.documentElement.style.getPropertyValue('--fs') === '18px'), 'Large text is selected');
  await layout('help-1600-dark-large');
  await page.reload({ waitUntil: 'networkidle' });
  check(await page.getByTestId('view-font-L').count() === 0 && await page.evaluate(() => document.documentElement.dataset.theme === 'dark' && document.documentElement.style.getPropertyValue('--fs') === '18px'), 'View preferences survive a reload');
  await openView();
  await page.getByTestId('view-font-M').click();
  await page.getByTestId('view-theme-light').click();
  await page.keyboard.press('Escape');
  check(await page.getByTestId('view-menu').evaluate((el) => el === document.activeElement), 'Escape closes View and restores its focus');

  // The public Postman documents are replaced with local fixture responses: no external network traffic occurs.
  await page.route('https://raw.githubusercontent.com/**', (route) => route.fulfill({ contentType: 'application/json', body: '{"fixture":true}' }));
  const downloads = [];
  page.on('download', (download) => downloads.push(download.suggestedFilename()));
  await theme('light');
  await page.keyboard.press('Escape');
  const firstDownload = page.waitForEvent('download');
  await page.getByTestId('postman-download').click();
  await firstDownload;
  await page.waitForEvent('download');
  check(postmanRequests.length === 2 && downloads.length === 2, 'Postman downloads both JSON fixtures (network fulfilled locally)');

  // One deliberately long, but ordinary, user label exercises wrapping through the real create/read workflow.
  await destination('connections');
  await page.getByRole('button', { name: 'Add mock console connection' }).click();
  await page.waitForSelector('[data-testid="conn-card"]');
  let card = page.getByTestId('conn-card').last();
  check(!(await card.locator('input[type="checkbox"]').isChecked()), 'writes are off for the new connection');
  check((await card.locator('.meta').textContent()).includes('secret: set'), 'the saved secret is write-only in the connection card');
  await page.waitForFunction(() => document.querySelector('[data-testid="live"]').textContent.includes('Credential accepted'));
  check((await page.getByTestId('live').textContent()).includes('HTTP 200'), 'the sample credential test succeeds');
  await shot('connection-1600-light');
  await destination('explorer');
  const longPage = await context.newPage();
  await longPage.route('**/api/connections', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const body = await response.json();
    body.connections[0].label = `Mock console (sample tenant) — ${'deliberately long connection name '.repeat(3)}`;
    await route.fulfill({ response, json: body });
  });
  await longPage.goto(`${base}/#/connections`, { waitUntil: 'networkidle' });
  await longPage.getByTestId('mode-modal-ok').click();
  check((await longPage.getByTestId('conn-card').locator('h3').textContent()).length > 80, 'the long connection name is visibly rendered');
  check(await longPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the long name has no page overflow');
  await longPage.screenshot({ path: path.join(shots, 'connection-long-name-1600-light.png'), fullPage: true });
  await longPage.close();
  await page.getByTestId('search').fill('users');
  await page.getByTestId('match-count').filter({ hasText: /of 447 operations match/ }).waitFor();
  check(!(await page.getByTestId('match-count').textContent()).startsWith('0 '), `the search answers (${(await page.getByTestId('match-count').textContent()).trim()})`);
  const read = await operation('GET', '/api/{ObjectMeta.Tenant}/v1/users');
  await read.getByTestId('call').click();
  await read.getByTestId('result-status').waitFor();
  check(await read.getByTestId('result-status').textContent() === '200', 'a mock GET returns 200 in its own result pane');
  check((await read.getByTestId('result-body').textContent()).includes('Users'), 'the result body is shown');
  await shot('explorer-1600-light');
  await accessibility('explorer desktop');

  await page.getByTestId('search').fill('users');
  const del = await operation('DELETE', '/api/{ObjectMeta.Tenant}/v1/users/{ObjectMeta.Namespace}/{ObjectMeta.Name}');
  await del.getByTestId('param-ObjectMeta.Name').fill('user-sample-2');
  await del.getByTestId('call').click();
  await del.getByTestId('result-error').waitFor();

  check((await del.getByTestId('result-error').textContent()).includes('writes_disabled'), 'the destructive browser call is refused with writes off');
  await destination('connections');
  const persistedConnection = page.getByTestId('conn-card').last();

  const writeSetting = page.waitForResponse((response) => response.url().endsWith('/settings') && response.request().method() === 'POST');
  await persistedConnection.locator('input[type="checkbox"]').click();
  check((await writeSetting).ok(), 'the per-connection write opt-in is accepted');
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="conn-card"] input[type="checkbox"]')].some((el) => el.checked));
  check(await persistedConnection.locator('input[type="checkbox"]').isChecked(), 'the per-connection writes switch opts in');
  await destination('explorer');
  await page.getByTestId('search').fill('users');
  const allowed = await operation('DELETE', '/api/{ObjectMeta.Tenant}/v1/users/{ObjectMeta.Namespace}/{ObjectMeta.Name}');
  await allowed.getByTestId('param-ObjectMeta.Name').fill('user-sample-2');
  await allowed.getByTestId('call').click();
  await allowed.getByTestId('result-status').waitFor();
  check(await allowed.getByTestId('result-status').textContent() === '200', 'the opted-in write runs only against the mock sample');
  await destination('audit');
  await page.getByTestId('audit-row').first().waitFor();
  check((await page.getByTestId('audit-row').count()) >= 3, 'the audit retains the credential and console calls');
  await shot('audit-1600-light');

  await page.setViewportSize({ width: 1100, height: 900 });
  await openSheet();
  await page.getByTestId('menu-sheet').getByRole('button', { name: 'Reset', exact: true }).click();
  await page.getByTestId('live').filter({ hasText: 'Reset:' }).waitFor({ state: 'attached' });
  await page.getByTestId('menu-button').evaluate((el) => new Promise((resolve) => { const deadline = performance.now() + 2000; const verify = () => { if (el === document.activeElement) return resolve(true); if (performance.now() >= deadline) return resolve(false); requestAnimationFrame(verify); }; verify(); })).then((ok) => check(ok, 'Menu Reset restores Menu focus'));
  await openSheet();
  await page.getByRole('button', { name: 'Present', exact: true }).click();
  await page.getByTestId('menu-button').evaluate((el) => new Promise((resolve) => { const deadline = performance.now() + 2000; const verify = () => { if (el === document.activeElement) return resolve(true); if (performance.now() >= deadline) return resolve(false); requestAnimationFrame(verify); }; verify(); })).then((ok) => check(ok, 'Menu Present restores Menu focus'));
  check(await page.evaluate(() => document.documentElement.dataset.present === '1') && await page.getByRole('toolbar', { name: 'Presenter controls' }).isVisible(), 'intermediate Menu opens Present');
  await page.keyboard.press('Escape');
  check(await page.evaluate(() => document.documentElement.dataset.present !== '1'), 'Escape leaves Present');
  await openSheet();
  await page.getByRole('button', { name: 'Talk track', exact: true }).click();
  await page.getByTestId('talk-track-dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.getByTestId('talk-track-dialog').waitFor({ state: 'detached' });
  check((await page.getByTestId('menu-sheet').count()) === 0, 'a sheet tool closes its sheet');
  await page.getByTestId('menu-button').evaluate((el) => new Promise((resolve) => { const deadline = performance.now() + 2000; const verify = () => { if (el === document.activeElement) return resolve(true); if (performance.now() >= deadline) return resolve(false); requestAnimationFrame(verify); }; verify(); })).then((ok) => check(ok, 'Escape from a sheet-opened Talk track restores Menu focus'));
  await page.setViewportSize({ width: 375, height: 900 });
  await openSheet();
  await page.getByRole('button', { name: 'Talk track', exact: true }).click();
  await page.getByTestId('talk-track-dialog').waitFor();
  await page.getByTestId('talk-track-dialog').locator('.fd-close-btn').click();
  await page.getByTestId('talk-track-dialog').waitFor({ state: 'detached' });
  await page.getByTestId('menu-button').evaluate((el) => new Promise((resolve) => { const deadline = performance.now() + 2000; const verify = () => { if (el === document.activeElement) return resolve(true); if (performance.now() >= deadline) return resolve(false); requestAnimationFrame(verify); }; verify(); })).then((ok) => check(ok, 'Close from a sheet-opened Talk track restores Menu focus'));
  await page.setViewportSize({ width: 1100, height: 900 });
  await layout('audit-1100-light');
  await page.getByTestId('page-diagram').click();
  check(await page.getByTestId('page-diagram').evaluate((el) => el === document.activeElement), 'desktop tab click retains the selected tab focus');
  await destination('diagram');
  await page.waitForSelector('.react-flow');
  await page.getByRole('button', { name: 'Simulate', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-testid="caption"]').textContent.startsWith('Step 1 of'));
  check((await page.getByTestId('caption').textContent()).startsWith('Step 1 of'), 'the unchanged diagram data simulates a run');
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  check((await page.getByTestId('caption').textContent()).includes('Press Simulate'), 'diagram Reset restores its initial state');
  await shot('diagram-1100-light');

  await page.setViewportSize({ width: 900, height: 900 });
  await openSheet();
  await page.getByTestId('menu-button').click();
  check((await page.getByTestId('menu-sheet').count()) === 0, 'clicking Menu a second time closes rather than reopens the sheet');
  await openSheet();
  check(await page.getByTestId('sheet-mode').textContent() === 'Mode: mock' && await page.locator('.top-menu__extra').isHidden(), 'the compact sheet includes Mode without duplicating the bar mark');
  check(await page.getByTestId('sheet-mode-mock').getAttribute('aria-pressed') === 'true' && await page.getByTestId('sheet-mode-real').getAttribute('aria-disabled') === 'true', 'the compact sheet has the same guarded Mock/Real switches');
  await page.keyboard.press('r');
  check(await page.getByTestId('sheet-mode-mock').getAttribute('aria-pressed') === 'true' && (await page.getByTestId('sheet-mode-real').getAttribute('title')).includes('Real is refused'), 'the locked compact Real control keeps its refusal explanation and Mock state');
  check(await page.getByTestId('sheet-mode-mock').getAttribute('aria-pressed') === 'true', 'a refused compact switch stays in Mock');
  await page.getByTestId('sheet-page-audit').click();
  await page.locator('[role="tabpanel"][aria-labelledby="panel-audit-label"]').waitFor();
  check((await page.locator('[role="tabpanel"]').getAttribute('aria-labelledby')) === 'panel-audit-label', 'compact selection retains the panel name after closing');
  await openSheet();
  await page.keyboard.press('Escape');
  check((await page.getByTestId('menu-sheet').count()) === 0 && await page.getByTestId('menu-button').evaluate((el) => el === document.activeElement), 'compact Escape closes and restores Menu focus');
  await theme('dark');
  await layout('audit-900-dark');
  await accessibility('compact sheet');
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 375, height: 812 });
  await layout('audit-375-dark');
  await openSheet();
  await page.getByTestId('menu-sheet').getByRole('link', { name: 'Help' }).click();
  await page.getByRole('heading', { name: 'Help: configure the Privilege side' }).waitFor();
  check((await page.getByTestId('menu-sheet').count()) === 0 && await page.getByTestId('menu-button').evaluate((el) => el === document.activeElement), 'phone Help selection closes the sheet and restores Menu focus');
  await openSheet();
  await page.getByTestId('sheet-page-explorer').focus();
  await page.keyboard.press('ArrowRight');
  check((await page.getByTestId('menu-sheet').count()) === 0 && await page.getByTestId('menu-button').evaluate((el) => el === document.activeElement) && (await page.evaluate(() => location.hash)) === '#/connections', 'phone ArrowRight selection closes the sheet and restores Menu focus');
  await openSheet();
  await page.getByTestId('sheet-page-connections').focus();
  await page.keyboard.press('Enter');
  check((await page.getByTestId('menu-sheet').count()) === 0 && await page.getByTestId('menu-button').evaluate((el) => el === document.activeElement) && (await page.evaluate(() => location.hash)) === '#/connections', 'phone Enter selection closes the sheet and restores Menu focus');
  await destination('audit');
  await theme('light');
  await layout('audit-375-light-menu');
  await accessibility('phone sheet light');
  await page.keyboard.press('Escape');
  await openView();
  await viewControl('font-L').click();
  check(await page.locator('.sheet [data-testid="verify-mark"] .verify__badge').textContent() === 'Verified', 'the compact sheet presents the same Verify mark');
  await layout('audit-375-light-large-menu');
  await page.keyboard.press('Escape');
  await layout('audit-375-light-large');
  await destination('explorer');
  check((await page.locator('[role="tabpanel"]').getAttribute('aria-labelledby')) === 'panel-explorer-label', 'phone destination changes retain the panel name');
  await openSheet();
  await page.setViewportSize({ width: 940, height: 900 });
  await page.getByTestId('menu-sheet').waitFor({ state: 'detached' });
  await page.waitForFunction(() => document.activeElement?.id === 'page-explorer');
  check(await page.getByTestId('page-explorer').evaluate((el) => el === document.activeElement), 'crossing to 940 closes the sheet and focuses the current destination');
  check(await page.getByTestId('page-explorer').isVisible(), 'desktop destinations are visible at 940');
  await page.getByTestId('page-explorer').focus();
  await page.setViewportSize({ width: 900, height: 900 });
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'menu-button');
  check(await page.getByTestId('menu-button').evaluate((el) => el === document.activeElement), 'crossing to compact focuses Menu instead of dropping to body');
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto(`${base}/#/help`);
  await page.waitForFunction(() => document.querySelectorAll('.top-menu__row > .shell-bar__nav [role="tab"][tabindex="0"]').length === 1 && !document.querySelector('.top-menu__row > .shell-bar__nav').inert);
  check(await page.locator('.top-menu__row > .shell-bar__nav [role="tab"][tabindex="0"]').count() === 1 && await page.getByTestId('page-explorer').getAttribute('aria-selected') === 'false', 'Help retains one keyboard-focusable destination without a false selection');
  await page.getByTestId('page-explorer').focus();
  await page.keyboard.press('ArrowRight');
  check((await page.evaluate(() => location.hash)) === '#/connections', 'a desktop destination arrow key still navigates from Help');

  for (const width of [1600, 1360, 1100, 940, 939, 768, 599, 375]) {
    await page.setViewportSize({ width, height: 900 });
    const size = await page.evaluate(() => ({ header: document.querySelector('.shell-bar').getBoundingClientRect().height, overflow: document.documentElement.scrollWidth > innerWidth }));
    check(size.header <= 64 && !size.overflow, `large text at ${width}px keeps the header within 64px and has no overflow`);
  }
  await page.setViewportSize({ width: 1600, height: 950 });
  await openView();
  await page.getByTestId('view-font-M').click();
  await page.keyboard.press('Escape');
  await page.getByTestId('reset').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="live"]').textContent.includes('Reset'));
  check((await page.getByTestId('live').textContent()).includes('Saved connections kept'), 'Reset reports that connections are kept');
  await destination('connections');
  check(!(await page.getByTestId('conn-card').locator('input[type="checkbox"]').isChecked()), 'header Reset turns writes off');
  await destination('audit');
  check((await page.getByTestId('audit-row').count()) === 0, 'header Reset clears the audit history');
} catch (e) {
  check(false, `the run failed: ${e.stack}`);
  await shot('failure');
} finally {
  check(offHost.length === 0, `the browser stayed on loopback (${offHost.length} non-Postman off-host requests)`);
  check(postmanRequests.every((url) => url.startsWith('https://raw.githubusercontent.com/curtismu7/privilege-api-explorer-LAB/main/postman/')), 'only the two documented Postman URLs were intercepted locally');
  check(pageErrors.length === 0, `no page errors (${pageErrors.join(' | ') || 'clean'})`);
  await browser.close();
  server.kill('SIGTERM');
  fs.rmSync(dataDir, { recursive: true, force: true });
  if (serverErr.length) console.log(`Server diagnostics: ${serverErr.join('').slice(-2000)}`);
}
process.exit(failures ? 1 : 0);
