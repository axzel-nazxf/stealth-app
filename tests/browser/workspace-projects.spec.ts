import { test, expect, type Page } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';
import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { build } from 'vite';

const baseURL = process.env.STEALTH_TEST_URL;
const executablePath = process.env.STEALTH_TEST_BROWSER_PATH;

test.use({
  baseURL,
  channel: executablePath ? undefined : 'msedge',
  launchOptions: executablePath ? { executablePath } : undefined,
  reducedMotion: 'reduce',
});

async function createAccount(page: Page, label: string) {
  await page.goto('/sign-up');
  await page.getByLabel('Full name').fill(label);
  await page.getByLabel('Email').fill(`${randomUUID()}@example.test`);
  const password = randomUUID();
  await page.locator('[name="password"]').fill(password);
  await page.locator('[name="password_confirmation"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await expect(
    page.getByRole('heading', { name: 'Projects', exact: true }),
  ).toBeVisible();
}

test('workspace projects are durable and private', async ({
  page,
  browser,
}) => {
  test.skip(!baseURL, 'Set STEALTH_TEST_URL to an isolated loopback instance');
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
  const errors: string[] = [];
  page.on('pageerror', (error) =>
    errors.push(`${new URL(page.url()).pathname} ${error.message}`),
  );

  for (const path of [
    '/',
    '/login',
    '/sign-up',
    '/forgot-password',
    '/reset-password/invalid',
    '/status',
  ]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(page.locator('main')).toBeVisible();
  }
  await createAccount(page, 'Workspace owner');
  await page.setViewportSize({ width: 390, height: 575 });
  const newProject = page.getByRole('button', { name: 'New project' });
  await newProject.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Project name')).toBeFocused();
  await expect(page.locator('html')).toHaveCSS('overflow-y', 'hidden');
  await page.keyboard.press('Escape');
  await expect(newProject).toBeFocused();
  await expect(page.locator('html')).not.toHaveCSS('overflow-y', 'hidden');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.keyboard.press('Enter');
  await page.getByLabel('Project name').fill('my-website');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'my-website' })).toBeVisible();
  const projectURL = page.url();
  const stale = await page.context().newPage();
  await stale.goto(projectURL);
  await stale
    .getByRole('button', { name: 'Delete project', exact: true })
    .click();

  await page.getByRole('button', { name: 'Add service', exact: true }).click();
  await page.getByLabel('Service name').fill('backend');
  await page.getByLabel('Service type').selectOption('API');
  await page.getByRole('button', { name: 'Add service definition' }).click();
  await expect(
    page.getByRole('button', { name: 'Remove backend' }),
  ).toBeVisible();
  const confirm = stale.getByRole('button', {
    name: 'Confirm project deletion',
  });
  await confirm.click();
  await expect(stale.getByRole('alert')).toContainText('This project changed');
  await expect(confirm).toBeDisabled();
  await stale.keyboard.press('Escape');
  await expect(
    stale.getByRole('button', { name: 'Remove backend' }),
  ).toBeVisible();
  await stale.close();
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Remove backend' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Rename project' }).click();
  await page.getByLabel('Project name').fill('renamed-website');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(
    page.getByRole('heading', { name: 'renamed-website' }),
  ).toBeVisible();

  for (const theme of ['Light', 'Dark']) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole('button', { name: 'Preferences' }).click();
    await page.getByRole('button', { name: theme, exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme',
      theme.toLowerCase(),
    );
    await page.keyboard.press('Escape');
    for (const width of [390, 768, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const fits = await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      );
      expect(fits, `${theme} at ${width}px`).toBe(true);
    }
  }

  await page.setViewportSize({ width: 390, height: 900 });
  const menu = page.getByRole('button', { name: 'Open menu' });
  await menu.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await page.setViewportSize({ width: 1280, height: 900 });

  const other = await browser.newContext({ baseURL });
  try {
    const visitor = await other.newPage();
    await createAccount(visitor, 'Different customer');
    await expect(
      visitor.getByRole('link', { name: 'renamed-website' }),
    ).toHaveCount(0);
    const denied = await visitor.goto(projectURL);
    expect(denied?.status()).toBe(404);
    expect((await visitor.goto('/admin'))?.status()).toBe(403);
  } finally {
    await other.close();
  }

  await page.getByRole('button', { name: 'Remove backend' }).click();
  await page.getByRole('button', { name: 'Confirm service removal' }).click();
  await expect(
    page.getByRole('button', { name: 'Remove backend' }),
  ).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Delete project', exact: true })
    .click();
  await page.getByRole('button', { name: 'Confirm project deletion' }).click();
  await expect(newProject).toBeVisible();
  await expect(page.getByRole('link', { name: 'renamed-website' })).toHaveCount(
    0,
  );
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(errors).toEqual([]);
});

test('checks, publishes, updates, rolls back and removes a Node.js backend', async ({
  page,
  browser,
}) => {
  test.skip(
    process.env.STEALTH_TEST_RUNNER !== '1',
    'Set STEALTH_TEST_RUNNER=1 to run the backend lifecycle acceptance test',
  );
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await createAccount(page, 'Backend owner');
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('hosted-backend');
  await page.getByRole('button', { name: 'Create project' }).click();
  const hosting = page.getByRole('region', { name: 'Backend hosting' });
  await expect(hosting).toBeVisible();
  const projectURL = page.url();

  const deploy = async (text: string, health = 200) => {
    const upload = hosting.getByRole('button', { name: /^Deploy backend/ });
    await upload.focus();
    await page.keyboard.press('Enter');
    const file = page.getByLabel('Backend ZIP archive');
    await expect(file).toBeFocused();
    await file.setInputFiles({
      name: 'backend.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(
        zipSync({
          'server.cjs': strToU8(
            text === 'syntax error'
              ? 'function {'
              : `const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
console.log('Application started');
http.createServer((req, res) => {
  res.setHeader('Content-Type', 'text/plain');
  if (req.url === '/isolation') {
    let writeBlocked = false;
    try { fs.writeFileSync('/stealth-isolation-check', 'test'); } catch { writeBlocked = true; }
    const blocked = (host, port) => new Promise(resolve => {
      let settled = false;
      const finish = value => { if (!settled) { settled = true; clearTimeout(timer); resolve(value); } };
      const socket = net.connect({ host, port });
      const timer = setTimeout(() => { socket.destroy(); finish(true); }, 1000);
      socket.once('connect', () => { socket.destroy(); finish(false); });
      socket.once('error', () => finish(true));
    });
    const iface = Object.values(os.networkInterfaces()).flat().find(item => item && item.family === 'IPv4' && !item.internal);
    const bridge = iface ? iface.address.split('.').slice(0, 3).concat('1').join('.') : '127.0.0.1';
    return Promise.all([blocked(bridge, 22), blocked('1.1.1.1', 443)]).then(([hostAccessBlocked, outboundBlocked]) =>
      res.end(JSON.stringify({
        hostAccessBlocked,
        outboundBlocked,
        socketAbsent: !fs.existsSync('/var/run/docker.sock'),
        dashboardSecretsAbsent: !process.env.APP_KEY && !process.env.DATABASE_URL && !process.env.STEALTH_RUNNER_TOKEN,
        writeBlocked,
        uid: process.getuid(),
      })),
    );
  }
  if (req.url === '/healthz') res.statusCode = ${health};
  res.end(${JSON.stringify(text)});
}).listen(8080, '0.0.0.0');`,
          ),
        }),
      ),
    });
    await page.getByRole('button', { name: 'Publish backend' }).click();
  };

  await deploy('First backend release');
  await expect(page.getByText('Application deployed.')).toBeVisible({
    timeout: 30000,
  });
  const liveLink = hosting.getByRole('link', { name: 'Open application' });
  const liveURL = (await liveLink.getAttribute('href'))!;
  const [site] = await Promise.all([
    page.waitForEvent('popup'),
    liveLink.click(),
  ]);
  await expect(site.locator('body')).toHaveText('First backend release');
  const boundary = await site.evaluate(async () =>
    (await fetch('/isolation')).json(),
  );
  expect(boundary).toEqual({
    hostAccessBlocked: true,
    outboundBlocked: true,
    socketAbsent: true,
    dashboardSecretsAbsent: true,
    writeBlocked: true,
    uid: 1000,
  });

  await hosting.getByText('Runtime logs', { exact: true }).click();
  await expect(hosting.getByText('Application started')).toBeVisible();

  for (const theme of ['Light', 'Dark']) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole('button', { name: 'Preferences' }).click();
    await page.getByRole('button', { name: theme, exact: true }).click();
    await page.keyboard.press('Escape');
    for (const width of [390, 768, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${theme} at ${width}`,
      ).toBe(true);
    }
  }

  const other = await browser.newContext({ baseURL });
  try {
    const otherPage = await other.newPage();
    await createAccount(otherPage, 'Different backend customer');
    expect((await otherPage.goto(projectURL))?.status()).toBe(404);
    expect((await otherPage.goto(liveURL))?.status()).toBe(200);
    expect(await other.cookies(liveURL)).toEqual([]);
  } finally {
    await other.close();
  }

  await deploy('syntax error');
  await expect(page.getByRole('alert')).toContainText('build check failed', {
    timeout: 30000,
  });
  await page.keyboard.press('Escape');
  await expect(hosting.getByText('Failed deployment log')).toBeVisible();
  await deploy('Unhealthy candidate', 503);
  await expect(page.getByRole('alert')).toContainText('/healthz', {
    timeout: 30000,
  });
  await page.keyboard.press('Escape');
  await site.reload();
  await expect(site.locator('body')).toHaveText('First backend release');

  await deploy('Second backend release');
  await expect(page.getByText('Application deployed.')).toBeVisible({
    timeout: 30000,
  });
  await expect(liveLink).toHaveAttribute('href', liveURL);
  await site.reload();
  await expect(site.locator('body')).toHaveText('Second backend release');
  await hosting.getByRole('button', { name: 'Roll back backend' }).click();
  await page.getByRole('button', { name: 'Confirm backend rollback' }).click();
  await expect(page.getByText('Application rolled back.')).toBeVisible({
    timeout: 30000,
  });
  await site.reload();
  await expect(site.locator('body')).toHaveText('First backend release');

  await page
    .getByRole('button', { name: 'Delete project', exact: true })
    .click();
  await page.getByRole('button', { name: 'Confirm project deletion' }).click();
  await expect(
    page.getByRole('heading', { name: 'Projects', exact: true }),
  ).toBeVisible();
  expect((await site.goto(liveURL))?.status()).toBe(404);
  expect(errors).toEqual([]);
});

test('hosts a built web app through publish, update and unpublish', async ({
  page,
  browser,
}, info) => {
  test.skip(
    !baseURL,
    'Set STEALTH_TEST_URL to an isolated loopback instance with hosting enabled',
  );
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
  const root = info.outputPath('react-app');
  await mkdir(root, { recursive: true });
  await writeFile(
    join(root, 'index.html'),
    '<!doctype html><html lang="en"><title>Hosting acceptance app</title><div id="root"></div><script type="module" src="/app.js"></script></html>',
  );
  await writeFile(
    join(root, 'app.js'),
    `import React from 'react';
import { createRoot } from 'react-dom/client';
import './app.css';
function App() {
  const [count, setCount] = React.useState(0);
  return React.createElement('main', null,
    React.createElement('h1', null, 'React app is live'),
    React.createElement('button', { onClick: () => setCount(count + 1) }, 'Count ' + count));
}
createRoot(document.getElementById('root')).render(React.createElement(App));`,
  );
  await writeFile(
    join(root, 'app.css'),
    'main { background: rgb(231, 242, 239); padding: 24px; }',
  );
  const require = createRequire(import.meta.url);
  const bundle = await build({
    root,
    configFile: false,
    logLevel: 'silent',
    resolve: {
      alias: {
        react: dirname(require.resolve('react/package.json')),
        'react-dom': dirname(require.resolve('react-dom/package.json')),
      },
    },
    build: { write: false },
  });
  if (Array.isArray(bundle) || !('output' in bundle))
    throw new Error('Expected one static build');
  const files = Object.fromEntries(
    bundle.output.map((item) => {
      const content = item.type === 'chunk' ? item.code : item.source;
      return [
        item.fileName,
        typeof content === 'string' ? strToU8(content) : content,
      ];
    }),
  );

  await createAccount(page, 'Hosting acceptance owner');
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('hosted-website');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(
    page.getByRole('heading', { name: 'hosted-website' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Deploy site' }).click();
  await expect(page.getByLabel('Site ZIP archive')).toBeFocused();
  await page.getByLabel('Site ZIP archive').setInputFiles({
    name: 'oversize.zip',
    mimeType: 'application/zip',
    buffer: Buffer.alloc(8 * 1024 * 1024 + 1),
  });
  await expect(page.getByRole('alert')).toContainText('8 MiB');
  await expect(page.getByLabel('Site ZIP archive')).toHaveValue('');
  await page.getByLabel('Site ZIP archive').setInputFiles({
    name: 'website.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(zipSync(files)),
  });
  await page
    .getByRole('checkbox', {
      name: 'Use index.html for single-page app routes',
    })
    .check();
  await page.getByRole('button', { name: 'Publish deployment' }).click();
  await expect(page.getByText('Deployment published.')).toBeVisible();
  const liveURL = await page
    .getByRole('link', { name: 'Open site' })
    .getAttribute('href');
  expect(new URL(liveURL!).hostname).toMatch(/^[a-f0-9-]+\.localhost$/);

  for (const theme of ['Light', 'Dark']) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole('button', { name: 'Preferences' }).click();
    await page.getByRole('button', { name: theme, exact: true }).click();
    await page.keyboard.press('Escape');
    for (const width of [390, 768, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const fits = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      );
      expect(fits, `${theme} hosting at ${width}px`).toBe(true);
    }
  }

  const [site] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('link', { name: 'Open site' }).click(),
  ]);
  await expect(
    site.getByRole('heading', { name: 'React app is live' }),
  ).toBeVisible();
  await expect(site.locator('main')).toHaveCSS(
    'background-color',
    'rgb(231, 242, 239)',
  );
  await site.getByRole('button', { name: 'Count 0' }).click();
  await expect(site.getByRole('button', { name: 'Count 1' })).toBeVisible();
  expect(await site.context().cookies(liveURL!)).toEqual([]);
  expect(
    (await site.goto(new URL('/account/settings', liveURL!).href))?.status(),
  ).toBe(200);
  await expect(
    site.getByRole('heading', { name: 'React app is live' }),
  ).toBeVisible();
  expect(
    await site.evaluate(async () => (await fetch('/assets/missing.js')).status),
  ).toBe(404);
  expect(
    await site.evaluate(
      async () => (await fetch('/', { method: 'POST' })).status,
    ),
  ).toBe(405);

  const stale = await page.context().newPage();
  await stale.goto(page.url());
  await stale
    .getByRole('button', { name: 'Unpublish site', exact: true })
    .click();
  await page.getByRole('button', { name: 'Deploy update' }).click();
  await page.getByLabel('Site ZIP archive').setInputFiles({
    name: 'invalid.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(zipSync({ 'notes.txt': strToU8('Missing index') })),
  });
  await page.getByRole('button', { name: 'Publish deployment' }).click();
  await expect(page.getByRole('alert')).toContainText('index.html');
  await site.reload();
  await expect(
    site.getByRole('heading', { name: 'React app is live' }),
  ).toBeVisible();
  await page.getByLabel('Site ZIP archive').setInputFiles({
    name: 'update.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(
      zipSync({
        'index.html': strToU8(
          '<!doctype html><html lang="en"><title>Updated site</title><h1>Update deployed</h1></html>',
        ),
      }),
    ),
  });
  await page.getByRole('button', { name: 'Publish deployment' }).click();
  await expect(page.getByRole('link', { name: 'Open site' })).toHaveAttribute(
    'href',
    liveURL!,
  );
  await site.goto(liveURL!);
  await expect(
    site.getByRole('heading', { name: 'Update deployed' }),
  ).toBeVisible();

  const confirm = stale.getByRole('button', { name: 'Confirm unpublish' });
  await confirm.click();
  await expect(stale.getByRole('alert')).toContainText('This site changed');
  await expect(confirm).toBeDisabled();
  await stale.keyboard.press('Escape');
  await stale
    .getByRole('button', { name: 'Unpublish site', exact: true })
    .click();
  await expect(confirm).toBeEnabled();
  await stale.close();

  const visitor = await browser.newContext();
  try {
    const visitorPage = await visitor.newPage();
    const response = await visitorPage.goto(liveURL!);
    expect(response?.status()).toBe(200);
    await expect(
      visitorPage.getByRole('heading', { name: 'Update deployed' }),
    ).toBeVisible();
  } finally {
    await visitor.close();
  }

  await page
    .getByRole('button', { name: 'Unpublish site', exact: true })
    .click();
  await page.getByRole('button', { name: 'Confirm unpublish' }).click();
  await expect(page.getByText('Site unpublished.')).toBeVisible();
  expect((await site.goto(liveURL!))?.status()).toBe(404);
  await page
    .getByRole('button', { name: 'Delete project', exact: true })
    .click();
  await page.getByRole('button', { name: 'Confirm project deletion' }).click();
  await expect(
    page.getByRole('heading', { name: 'Projects', exact: true }),
  ).toBeVisible();
});

test('support tickets persist and stay private to the customer and admin', async ({
  page,
  browser,
}) => {
  const adminEmail = process.env.STEALTH_TEST_ADMIN_EMAIL;
  const adminPassword = process.env.STEALTH_TEST_ADMIN_PASSWORD;
  test.skip(
    !baseURL || !adminEmail || !adminPassword,
    'Set an isolated loopback app URL and local admin fixture credentials',
  );
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const subject = 'Static site unavailable ' + randomUUID();
  await createAccount(page, 'Support customer');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('link', { name: 'Support', exact: true }).click();
  await page.getByRole('button', { name: 'New ticket' }).click();
  await page.getByLabel('Topic').selectOption('Deployments');
  await page.getByLabel('Subject').fill(subject);
  await page
    .getByLabel('Message')
    .fill('The site stopped responding after publish.');
  await page.route(
    '**/dashboard/tickets',
    (route) =>
      route.fulfill({
        status: 429,
        headers: { 'Retry-After': '25' },
        json: {},
      }),
    { times: 1 },
  );
  await page.getByRole('button', { name: 'Create ticket' }).click();
  await expect(page.getByRole('alert')).toContainText('25 seconds');
  await expect(page.getByLabel('Message')).toHaveValue(
    'The site stopped responding after publish.',
  );
  await page.getByRole('button', { name: 'Create ticket' }).click();
  await expect(page.getByRole('heading', { name: subject })).toBeVisible();
  await expect(page.getByText('Open', { exact: true })).toBeVisible();

  const adminContext = await browser.newContext({ baseURL });
  const otherContext = await browser.newContext({ baseURL });
  try {
    const admin = await adminContext.newPage();
    await admin.goto('/login');
    await admin.getByLabel('Email').fill(adminEmail!);
    await admin.locator('[name="password"]').fill(adminPassword!);
    await admin.getByRole('button', { name: 'Sign in', exact: true }).click();
    await admin.getByRole('link', { name: 'Support', exact: true }).click();
    await admin.getByRole('button', { name: new RegExp(subject) }).click();
    await admin.getByLabel('Reply').fill('We are checking the site route.');
    await admin.getByRole('button', { name: 'Send reply' }).click();
    await expect(
      admin.getByText('Awaiting customer', { exact: true }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Refresh' }).click();
    await expect(
      page.getByText('We are checking the site route.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Resolve ticket' }).click();
    await expect(page.getByText('Resolved', { exact: true })).toBeVisible();

    const other = await otherContext.newPage();
    await createAccount(other, 'Another support customer');
    await other.getByRole('link', { name: 'Support', exact: true }).click();
    await expect(other.getByText('No tickets yet')).toBeVisible();
    await expect(other.getByText(subject)).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await adminContext.close();
    await otherContext.close();
  }
});

test('restored navigation opens role-specific pages without preview controls', async ({
  page,
  browser,
}) => {
  const adminEmail = process.env.STEALTH_TEST_ADMIN_EMAIL;
  const adminPassword = process.env.STEALTH_TEST_ADMIN_PASSWORD;
  test.skip(
    !baseURL || !adminEmail || !adminPassword,
    'Set an isolated loopback app URL and local admin fixture credentials',
  );
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');

  await createAccount(page, 'Navigation customer');
  const adminContext = await browser.newContext({ baseURL });
  const admin = await adminContext.newPage();
  const errors: string[] = [];
  for (const tab of [page, admin]) {
    tab.on('pageerror', (error) => errors.push(error.message));
    await tab.setViewportSize({ width: 1280, height: 900 });
  }

  const customerPages = [
    ['Overview', '/dashboard/overview'],
    ['Projects', '/dashboard'],
    ['Deployments', '/dashboard/deployments'],
    ['Storage', '/dashboard/storage'],
    ['Databases', '/dashboard/databases'],
    ['Domains', '/dashboard/domains'],
    ['Monitoring', '/dashboard/monitoring'],
    ['Notifications', '/dashboard/notifications'],
    ['Activity Logs', '/dashboard/activity-logs'],
    ['Billing', '/dashboard/billing'],
    ['Settings', '/dashboard/settings'],
    ['Support', '/dashboard/support'],
  ];
  const adminPages = [
    ['Overview', '/admin', 'Administration'],
    ['Incidents', '/admin/incidents'],
    ['Services', '/admin/services'],
    ['Build queue', '/admin/build-queue'],
    ['Customers', '/admin/customers'],
    ['Infrastructure', '/admin/infrastructure'],
    ['Finance', '/admin/finance'],
    ['Support', '/admin/support'],
    ['System settings', '/admin/system-settings'],
    ['Admin activity', '/admin/admin-activity'],
  ];

  try {
    await admin.goto('/login');
    await admin.getByLabel('Email').fill(adminEmail!);
    await admin.locator('[name="password"]').fill(adminPassword!);
    await admin.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(admin).toHaveURL(/\/admin$/);
    for (const path of ['/login', '/sign-up', '/forgot-password']) {
      expect((await admin.goto(path))?.status()).toBe(200);
      await expect(admin).toHaveURL(/\/admin$/);
    }

    for (const [tab, pages] of [
      [page, customerPages],
      [admin, adminPages],
    ] as const) {
      const navigation = tab.getByRole('navigation', { name: 'Workspace' });
      await expect(navigation.getByRole('link')).toHaveCount(pages.length);
      const group = navigation.getByRole('button', {
        name: tab === admin ? 'Operate' : 'Build',
        exact: true,
      });
      const overview = navigation.getByRole('link', { name: 'Overview' });
      await group.focus();
      await tab.keyboard.press('Enter');
      await expect(group).toHaveAttribute('aria-expanded', 'false');
      await expect(overview).toHaveCount(0);
      const toggle = tab.getByRole('button', { name: 'Toggle sidebar' });
      await toggle.click();
      await expect(navigation.getByRole('link')).toHaveCount(pages.length);
      await tab.reload();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await overview.focus();
      await tab.keyboard.press('Tab');
      await tab.keyboard.press('Shift+Tab');
      await expect(overview.getByText('Overview')).toBeVisible();
      await toggle.click();
      for (const [name, path, heading = name] of pages) {
        const link = navigation.getByRole('link', { name, exact: true });
        await link.click();
        await expect(tab).toHaveURL(new URL(path, baseURL!).href);
        await expect(link).toHaveAttribute('aria-current', 'page');
        await expect(
          tab.getByRole('heading', { name: heading, exact: true }),
        ).toBeVisible();
        if (tab === admin) {
          await expect(
            tab.getByText('MFA required', { exact: true }),
          ).toHaveCount(0);
        }
      }

      for (const theme of ['Light', 'Dark']) {
        await tab.setViewportSize({ width: 1280, height: 900 });
        await tab.getByRole('button', { name: 'Preferences' }).click();
        await tab.getByRole('button', { name: theme, exact: true }).click();
        await tab.keyboard.press('Escape');
        await expect(tab.locator('html')).toHaveAttribute(
          'data-theme',
          theme.toLowerCase(),
        );
        for (const width of [390, 768, 1280, 1440, 1920]) {
          await tab.setViewportSize({ width, height: 900 });
          expect(
            await tab.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            `${tab === admin ? 'Admin' : 'Customer'} ${theme} at ${width}px`,
          ).toBe(true);
        }
      }

      await tab.setViewportSize({ width: 390, height: 900 });
      const menu = tab.getByRole('button', { name: 'Open menu' });
      await menu.focus();
      await tab.keyboard.press('Enter');
      const drawer = tab.getByRole('dialog', { name: 'Menu' });
      await expect(drawer).toBeVisible();
      await tab.setViewportSize({ width: 901, height: 900 });
      await expect(drawer).toHaveCount(0);
      await tab.setViewportSize({ width: 390, height: 844 });
      await menu.focus();
      await tab.keyboard.press('Enter');
      const destination = tab === admin ? 'Customers' : 'Storage';
      const link = drawer.getByRole('link', { name: destination, exact: true });
      await link.focus();
      await tab.keyboard.press('Enter');
      await expect(drawer).toHaveCount(0);
      await expect(
        tab.getByRole('heading', { name: destination, exact: true }),
      ).toBeVisible();
      await expect(tab.locator('#sd-content')).toBeFocused();
      if (tab === page) {
        await expect(
          tab.getByRole('main').getByText('Browser preview', { exact: true }),
        ).toBeVisible();
      }
      await expect(
        tab.getByRole('button', { name: /load examples|use demo data/i }),
      ).toHaveCount(0);
    }

    expect((await page.goto('/admin/customers'))?.status()).toBe(403);
    expect((await admin.goto('/dashboard/deployments'))?.status()).toBe(403);
    expect(errors).toEqual([]);
  } finally {
    await adminContext.close();
  }
});

test('landing menus work with keyboard and touch without replacing the chosen theme', async ({
  page,
}) => {
  test.skip(!baseURL, 'Set STEALTH_TEST_URL to an isolated loopback instance');
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  const platform = nav.getByRole('button', { name: 'Platform' });
  if (!(await platform.count())) {
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(
      page.getByRole('link', { name: 'Create account' }),
    ).toHaveAttribute('href', '/sign-up');
    await page.getByRole('link', { name: 'System status' }).press('Enter');
    await expect(
      page.getByRole('heading', { name: 'System status' }),
    ).toBeVisible();
    expect(errors).toEqual([]);
    return;
  }
  await platform.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: 'Platform' });
  await expect(menu.getByRole('menuitem').first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem').nth(1)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(platform).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  const toggle = page.getByRole('button', { name: 'Open menu' });
  await toggle.click();
  const drawer = page.locator('[data-mobile-panel]');
  for (const title of ['Agents', 'Resources', 'Platform']) {
    const button = drawer.getByRole('button', { name: title });
    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(
      drawer.locator('div:not([hidden]) > div > a:visible').first(),
    ).toBeVisible();
  }
  await drawer.getByRole('link', { name: 'App resources' }).click();
  await expect(page).toHaveURL(/#deploy$/);
  await expect(drawer).toBeHidden();
  await expect(page.locator('html')).not.toHaveCSS('overflow', 'hidden');
  await toggle.click();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await toggle.click();
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.locator('html')).not.toHaveCSS('overflow', 'hidden');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('link', { name: 'Estimate compute costs' }).click();
  await expect(page.locator('#compute-pricing')).toBeInViewport();
  await page.getByRole('tab', { name: 'Flex compute' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Pro compute' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.locator('[data-hero-tab="2"]').click();
  await expect(
    page.locator('[data-hero-tab="2"] [data-hero-progress]'),
  ).toBeVisible();
  const faq = page.locator('[data-faq-button]').first();
  await faq.click();
  await expect(faq).toHaveAttribute('aria-expanded', 'true');
  await expect(
    page.locator('footer').getByRole('link', { name: 'Status' }),
  ).toHaveAttribute('href', '/status');
  expect(errors).toEqual([]);
});

test('keyboard page search, cost estimates and local service activity', async ({
  page,
}) => {
  test.skip(!baseURL, 'Set STEALTH_TEST_URL to an isolated loopback instance');
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await createAccount(page, 'Project designer');
  const search = page.getByRole('button', { name: 'Search pages' });
  await search.focus();
  await page.keyboard.press('Control+k');
  const input = page.getByLabel('Find a page');
  await expect(input).toBeFocused();
  await expect(
    page.getByRole('dialog').getByRole('link', { name: 'Customers' }),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(search).toBeFocused();
  await page.keyboard.press('Enter');
  await input.fill('billing');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Estimate only', { exact: true })).toBeVisible();
  await page.getByRole('slider').focus();
  await page.keyboard.press('End');
  await expect(page.locator('output')).toContainText('$6.00');
  await page.getByRole('button', { name: 'Pro', exact: true }).click();
  await page.getByRole('combobox').selectOption('2');
  await expect(page.locator('output')).toContainText('$128.00');
  await page.goto('/dashboard/monitoring');
  await expect(
    page.getByRole('heading', { name: 'Backend traffic' }),
  ).toBeVisible();
  const preview = page.getByText('Browser preview · Simulated services');
  await preview.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Load sample services' }).click();
  await page.reload();
  await preview.click();
  await page
    .getByRole('button', { name: /^Inspect / })
    .first()
    .click();
  await page.getByRole('button', { name: 'Service activity' }).click();
  await expect(
    page.getByRole('button', { name: 'Show all services' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Show all services' }).click();
  await page.reload();
  await preview.click();
  await expect(
    page.getByText('Loaded simulated service examples'),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test('storage keeps row actions separate from bulk selection and failed bucket writes', async ({
  page,
}) => {
  test.skip(!baseURL, 'Set STEALTH_TEST_URL to an isolated loopback instance');
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
  await createAccount(page, 'Storage customer');
  await page.goto('/dashboard/storage');
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true });
  async function createBucket(name: string) {
    await button('New bucket').click();
    await page.getByLabel('Bucket name').fill(name);
    await button('Create').click();
  }
  await createBucket('archive');
  await page.getByLabel('Upload files').setInputFiles(
    ['keep.txt', 'discard.txt'].map((name) => ({
      name,
      mimeType: 'text/plain',
      buffer: Buffer.from(name),
    })),
  );
  const keep = page.getByLabel('Select keep.txt');
  await keep.check();
  await button('Delete discard.txt').click();
  await expect(page.getByRole('dialog')).toContainText('discard.txt');
  await button('Confirm deletion').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(keep).toBeVisible();
  await expect(button('discard.txt')).toHaveCount(0);
  await keep.check();
  await page.getByLabel('Search current folder').fill('none');
  await expect(button('Delete selected')).toHaveCount(0);
  await page.getByLabel('Search current folder').clear();
  await expect(keep).not.toBeChecked();
  await page.reload();
  await expect(keep).toBeVisible();

  const other = await page.context().newPage();
  await other.goto(page.url());
  await other.getByRole('button', { name: 'New folder' }).click();
  await other.getByLabel('Folder name').fill('reports');
  await other.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(
    other.getByRole('button', { name: 'reports', exact: true }),
  ).toBeVisible();
  await other.close();
  await createBucket('conflicting');
  await expect(page.getByRole('alert')).toContainText('Another tab');
  await expect(keep).toBeVisible();
  await page.reload();
  await expect(button('reports')).toBeVisible();
  await keep.check();
  await button('Delete selected').click();
  await button('Confirm deletion').click();
  await expect(keep).toHaveCount(0);
  await expect(button('reports')).toBeVisible();
});

test('database preview runs a query and restores a local backup after a row is deleted', async ({
  page,
}) => {
  test.skip(!baseURL, 'Set STEALTH_TEST_URL to an isolated loopback instance');
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
  await createAccount(page, 'Database customer');
  await page.goto('/dashboard/databases');
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true });
  await button('Browser preview').click();
  await button('New database').click();
  await page.getByLabel('Database name').fill('empty_store');
  await button('Create database').click();
  await expect(
    page.getByRole('heading', { name: 'empty_store' }),
  ).toBeVisible();
  const emptyURL = page.url();
  await button('All databases').click();
  await button('New database').click();
  await page.getByLabel('Database name').fill('storefront');
  await page
    .getByLabel('Initial data')
    .selectOption({ label: 'Sample products' });
  await button('Create database').click();
  await expect(page.getByRole('cell', { name: 'Notebook' })).toBeVisible();
  await button('SQL editor').click();
  const editor = page.getByLabel('SQL query');
  await editor.fill('SELECT name FROM products WHERE stock = 0;');
  await editor.press('Control+Enter');
  await expect(page.getByRole('cell', { name: 'Pencil' })).toBeVisible();
  await button('Backups').click();
  await button('Create backup').click();
  await expect(button('Restore')).toBeVisible();
  await button('Tables').click();
  await button('Delete row 1').click();
  await button('Confirm delete row').click();
  await expect(page.getByRole('cell', { name: 'Notebook' })).toHaveCount(0);
  await button('Backups').click();
  await button('Restore').click();
  await page.getByLabel('Type storefront to confirm').fill('storefront');
  await button('Confirm restore backup').click();
  await expect(page.getByText('Backup restored.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('cell', { name: 'Notebook' })).toBeVisible();

  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await button('Edit row 1').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goto(emptyURL);
  await expect(
    page.getByRole('heading', { name: 'empty_store' }),
  ).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('password change keeps this session and signs out a second browser', async ({
  page,
  browser,
}) => {
  test.skip(!baseURL, 'Set STEALTH_TEST_URL to an isolated loopback instance');
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
  const other = await browser.newPage({ baseURL });
  try {
    const email = randomUUID() + '@example.test';
    const current = randomUUID();
    const next = randomUUID();
    await page.goto('/sign-up');
    await page.getByLabel('Full name').fill('Password change');
    await page.getByLabel('Email').fill(email);
    for (const name of ['password', 'password_confirmation'])
      await page.locator('[name="' + name + '"]').fill(current);
    await page.locator('button[type=submit]').click();
    await expect(page).toHaveURL(new URL('/dashboard', baseURL!).href);
    await other.goto('/login');
    await other.getByLabel('Email').fill(email);
    await other.locator('[name=password]').fill(current);
    await other.locator('button[type=submit]').click();
    await expect(other).toHaveURL(new URL('/dashboard', baseURL!).href);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard/settings');
    await page.getByRole('button', { name: 'Change password' }).press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Change password' });
    await expect(dialog.getByLabel('Current password')).toBeFocused();
    await dialog.getByLabel('Current password').fill(current);
    await dialog.getByLabel('New password', { exact: true }).fill(next);
    await dialog.getByLabel('Confirm new password').fill(next);
    await dialog.getByRole('button', { name: 'Save password' }).press('Enter');
    await expect(
      page.getByText('Password changed. Other devices have been signed out.'),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole('button', { name: 'Change password' }),
    ).toBeVisible();
    await other.reload();
    await expect(other).toHaveURL(new URL('/login', baseURL!).href);
  } finally {
    await other.close();
  }
});

test('private files follow the account across browsers and stay out of the preview', async ({
  page,
  browser,
}) => {
  test.skip(!baseURL, 'Set STEALTH_TEST_URL to an isolated loopback instance');
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
  const second = await browser.newPage({ baseURL });
  try {
    const email = randomUUID() + '@example.test',
      password = randomUUID();
    await page.goto('/sign-up');
    await page.getByLabel('Full name').fill('Storage owner');
    await page.getByLabel('Email').fill(email);
    for (const name of ['password', 'password_confirmation'])
      await page.locator('[name="' + name + '"]').fill(password);
    await page.locator('button[type=submit]').click();
    await expect(page).toHaveURL(new URL('/dashboard', baseURL!).href);
    await page.goto('/dashboard/storage');
    await page.getByRole('button', { name: 'New bucket' }).press('Enter');
    await page.getByLabel('Bucket name').fill('private-documents');
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await page.getByLabel('Upload files').setInputFiles({
      name: 'report.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Private test document'),
    });
    await expect(page.getByLabel('Select report.txt')).toBeVisible();
    await page.getByRole('button', { name: 'Browser preview' }).press('Enter');
    await expect(page.getByText('Create a private bucket')).toBeVisible();
    await expect(page.getByLabel('Select report.txt')).toHaveCount(0);
    await second.goto('/login');
    await second.getByLabel('Email').fill(email);
    await second.locator('[name=password]').fill(password);
    await second.locator('button[type=submit]').click();
    await expect(second).toHaveURL(new URL('/dashboard', baseURL!).href);
    await second.goto('/dashboard/storage');
    await second
      .getByRole('button', { name: 'report.txt', exact: true })
      .click();
    await expect(second.getByRole('dialog')).toContainText(
      'Private test document',
    );
    const file = second.waitForEvent('download');
    await second.getByRole('button', { name: 'Download file' }).click();
    const download = await file;
    expect(download.suggestedFilename()).toBe('report.txt');
    expect(await download.failure()).toBeNull();
    await second.keyboard.press('Escape');
    await second.getByRole('button', { name: 'Delete bucket' }).click();
    await second.getByRole('button', { name: 'Confirm deletion' }).click();
    await expect(second.getByText('Create a private bucket')).toBeVisible();
    await page.getByRole('button', { name: 'Private storage' }).click();
    await expect(page.getByText('Create a private bucket')).toBeVisible();
  } finally {
    await second.close();
  }
});

test('private MySQL persists tables, queries and restores data independently of preview', async ({
  page,
}) => {
  test.skip(
    !baseURL || !process.env.STEALTH_TEST_MYSQL_DIR,
    'Use an isolated loopback app with its own MySQL server',
  );
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
  await createAccount(page, 'MySQL owner');
  await page.goto('/dashboard/databases');
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true });
  const dialog = page.getByRole('dialog');
  await expect(button('Private MySQL')).toHaveAttribute('aria-pressed', 'true');
  await button('New database').press('Enter');
  await page.getByLabel('Database name').fill('shop');
  await button('Create database').click();
  await button('New table').click();
  await dialog.getByLabel('Table name').fill('products');
  await dialog.getByLabel('Column 1').fill('title');
  await button('Create table').click();
  await button('Import CSV').click();
  await page.getByLabel('CSV file').setInputFiles({
    name: 'products.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('title\nNotebook\nPencil'),
  });
  await dialog.getByRole('button', { name: 'Import CSV' }).click();
  await expect(page.getByRole('cell', { name: 'Notebook' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('cell', { name: 'Pencil' })).toBeVisible();
  await button('SQL editor').press('Enter');
  const editor = page.getByLabel('SQL query');
  await editor.fill('SELECT VERSION() AS engine;');
  await editor.press('Control+Enter');
  await expect(page.getByRole('cell', { name: /^8\.4\./ })).toBeVisible();
  await editor.fill('SELECT title FROM products WHERE id = 2;');
  await editor.press('Control+Enter');
  await expect(page.getByRole('cell', { name: 'Pencil' })).toBeVisible();
  await editor.fill('DELETE FROM products');
  await editor.press('Control+Enter');
  await expect(page.getByRole('alert')).toContainText('Use SELECT');
  await button('Backups').click();
  await button('Create backup').click();
  await expect(button('Restore')).toBeVisible();
  await button('Tables').click();
  await button('Delete row 1').click();
  await button('Confirm delete row').click();
  await expect(page.getByRole('cell', { name: 'Notebook' })).toHaveCount(0);
  await button('Backups').click();
  await button('Restore').click();
  await page.getByLabel('Type shop to confirm').fill('shop');
  await button('Confirm restore backup').click();
  await expect(page.getByText('Backup restored.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('cell', { name: 'Notebook' })).toBeVisible();
  await button('Browser preview').press('Enter');
  await expect(page.getByText('Create a MySQL preview')).toBeVisible();
  await button('Private MySQL').press('Enter');
  await page.getByRole('button', { name: /shop.*Shared/ }).click();
  await expect(page.getByRole('cell', { name: 'Notebook' })).toBeVisible();
  await button('Delete database').click();
  await page.getByLabel('Type shop to confirm').fill('shop');
  await button('Confirm delete database').click();
  await expect(
    page.getByText('Create your first MySQL database'),
  ).toBeVisible();
});

test('domain ownership checks stay separate from active routing', async ({
  page,
}) => {
  test.skip(!baseURL, 'Use a local instance');
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
  await createAccount(page, 'Domain owner');
  await page.goto('/dashboard/domains');
  await page.getByRole('button', { name: 'Add hostname' }).press('Enter');
  await page.getByLabel('Hostname', { exact: true }).fill('app.example.org');
  await page
    .getByRole('button', { name: 'Create TXT record instructions' })
    .click();
  await expect(page.getByLabel('TXT name', { exact: true })).toHaveValue(
    '_stealth.app.example.org',
  );
  await expect(page.getByLabel('TXT value', { exact: true })).toHaveValue(
    /^stealth-verification=/,
  );
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copy TXT name' }).click();
  await expect(page.getByText('Copied', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    '_stealth.app.example.org',
  );
  await page.reload();
  await expect(page.getByText('Awaiting verification')).toBeVisible();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByRole('button', { name: 'Remove check' }).click();
  await expect(page.getByLabel('TXT value', { exact: true })).toHaveCount(0);
});

test('public GitHub branch deploys to the isolated site reader', async ({
  page,
}) => {
  test.skip(
    !baseURL || !process.env.STEALTH_TEST_PUBLIC_GITHUB,
    'Requires external public GitHub access and loopback hosting',
  );
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
  await createAccount(page, 'Repository owner');
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true });
  await button('New project').click();
  await page.getByLabel('Project name').fill('github-site');
  await button('Create project').click();
  await button('Deploy site').click();
  await page.getByLabel('Deployment source').selectOption('github');
  await page
    .getByLabel('Public repository')
    .fill('mdn/beginner-html-site-styled');
  await button('Publish deployment').click();
  await expect(page.getByText('Deployment published.')).toBeVisible({
    timeout: 30000,
  });
  const url = await page
    .getByRole('link', { name: 'Open site' })
    .getAttribute('href');
  expect(new URL(url!).hostname.endsWith('.localhost')).toBeTruthy();
  const tab = await page.context().newPage();
  expect((await tab.goto(url!))?.status()).toBe(200);
  await expect(tab.locator('h1')).toBeVisible();
  await tab.close();
  await button('Unpublish site').click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Confirm unpublish' })
    .click();
  await expect(page.getByText('Site unpublished.')).toBeVisible();
});

test('project views, profile edits, activity downloads and platform checks', async ({
  page,
}) => {
  test.skip(!baseURL, 'Use a local instance');
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true });
  await createAccount(page, 'Design lead');
  await button('New project').click();
  await page.getByLabel('Project name').fill('product-design');
  await button('Create project').click();
  await expect(
    page.getByRole('heading', { name: 'product-design' }),
  ).toBeVisible();
  await page.goto('/dashboard');
  await button('List view').click();
  await page.reload();
  await expect(page.getByRole('table', { name: 'Projects' })).toBeVisible();
  await button('Grid view').click();
  await page.getByLabel('Sort projects').selectOption('name');
  await expect(page).toHaveURL(/sort=name/);
  await page.getByLabel('Filter projects').selectOption('published');
  await expect(page.getByText('No matching projects')).toBeVisible();
  await button('Clear filters').click();
  await expect(
    page.getByRole('heading', { name: 'product-design' }),
  ).toBeVisible();
  const search = page.getByLabel('Search by name or ID');
  await search.fill('unknown');
  await expect(page.getByText('No matching projects')).toBeVisible();
  await search.fill('DESIGN');
  await expect(
    page.getByRole('heading', { name: 'product-design' }),
  ).toBeVisible();
  await page.keyboard.press('Control+k');
  const find = page.getByLabel('Find a page');
  await find.fill('settings');
  await find.press('ArrowDown');
  await expect(
    page.getByRole('dialog').getByRole('link', { name: 'Settings' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await button('Edit name').click();
  await page.getByLabel('Display name').fill('Mira Anderson');
  await button('Save name').click();
  await expect(page.getByText('Display name updated.')).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Mira Anderson' }),
  ).toBeVisible();
  await page.goto('/dashboard/activity-logs');
  await page.getByLabel('Find an event or project').fill('missing');
  await expect(button('Export CSV')).toBeDisabled();
  await page.getByLabel('Find an event or project').fill('product-design');
  const download = page.waitForEvent('download');
  await button('Export CSV').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('workspace-activity.csv');
  expect((await (await file.createReadStream()).toArray()).join('')).toContain(
    'product-design',
  );
  await page.goto('/dashboard/monitoring');
  await expect(page.getByText(/1 of 1 checks passed/)).toBeVisible();
  await button('Pause').click();
  await page.route('**/up', (route) => route.fulfill({ status: 503 }));
  await button('Resume').click();
  await expect(page.getByText(/1 of 2 checks passed/)).toBeVisible();
});

test('a project claims, publishes, changes and retires a named subdomain', async ({
  page,
}) => {
  test.skip(!baseURL, 'Use a local instance with a site reader');
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
  await createAccount(page, 'Subdomain owner');
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true });
  const label = 'studio-' + randomUUID().slice(0, 8);
  await button('New project').click();
  await page.getByLabel('Project name').fill(label);
  await button('Create project').click();

  const address = page.getByRole('region', { name: 'Project address' });
  const choose = button('Choose subdomain');
  await choose.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Subdomain', { exact: true })).toBeFocused();
  await expect(page.getByLabel('Subdomain', { exact: true })).toHaveValue(
    label,
  );
  await button('Save address').click();
  await expect(address).toContainText(
    'Publish the static site to activate this address',
  );

  await button('Deploy site').click();
  await page.getByLabel('Site ZIP archive').setInputFiles({
    name: 'studio.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(
      zipSync({ 'index.html': strToU8('<h1>Named subdomain proof</h1>') }),
    ),
  });
  await button('Publish deployment').click();
  await expect(page.getByText('Deployment published.')).toBeVisible();
  const link = address.getByRole('link');
  const first = (await link.getAttribute('href'))!;
  expect(new URL(first).hostname).toBe(label + '.localhost');
  const canonical = (await page
    .getByRole('link', { name: 'Open site', exact: true })
    .getAttribute('href'))!;
  for (const url of [first, canonical]) {
    const res = await page.request.get(url);
    expect(res.status()).toBe(200);
    expect(await res.text()).toContain('Named subdomain proof');
  }

  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
  }
  const stale = await page.context().newPage();
  try {
    await stale.goto(page.url());
    await stale
      .getByRole('button', { name: 'Remove address', exact: true })
      .click();
    await expect(stale.getByRole('dialog')).toContainText(label + '.localhost');
    await button('Edit address').click();
    await page.getByLabel('Subdomain', { exact: true }).fill(label + '-new');
    await button('Save address').click();
    await expect(link).toContainText(label + '-new.localhost');
    await stale
      .getByRole('button', { name: 'Retire address', exact: true })
      .click();
    await expect(stale.getByRole('dialog').getByRole('alert')).toContainText(
      'The project changed.',
    );
  } finally {
    await stale.close();
  }

  expect((await page.request.get(first)).status()).toBe(404);
  const second = (await link.getAttribute('href'))!;
  expect((await page.request.get(second)).status()).toBe(200);
  await button('Remove address').click();
  await button('Retire address').click();
  await expect(choose).toBeVisible();
  expect((await page.request.get(second)).status()).toBe(404);
  expect((await page.request.get(canonical)).status()).toBe(200);
});

test('architecture canvas saves positions and connections across tabs', async ({
  page,
}) => {
  test.skip(!baseURL, 'Set STEALTH_TEST_URL to an isolated loopback instance');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await createAccount(page, 'Architecture owner');
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('atelier');
  await page.getByRole('button', { name: 'Create project' }).click();
  const architecture = page.getByRole('region', { name: 'Architecture' });
  await expect(architecture.getByText('Start with a service')).toBeVisible();

  for (const [name, kind] of [
    ['storefront', 'Web app'],
    ['checkout-api', 'API'],
    ['orders-db', 'MySQL'],
  ]) {
    await architecture
      .getByRole('button', { name: 'Add service', exact: true })
      .click();
    await page.getByLabel('Service name').fill(name);
    await page.getByLabel('Service type').selectOption(kind);
    await page.getByRole('button', { name: 'Add service definition' }).click();
    await expect(
      architecture.getByRole('button', { name: `Remove ${name}`, exact: true }),
    ).toBeVisible();
  }

  const stale = await page.context().newPage();
  await stale.goto(page.url());
  await page.bringToFront();
  const canvas = architecture.locator('.react-flow');
  const node = canvas.locator(
    '.react-flow__node[aria-label="checkout-api, API"]',
  );
  await expect(node).toBeVisible();
  const initialPosition = await node.evaluate(
    (element) => element.style.transform,
  );
  await node.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+ArrowDown');
  await expect
    .poll(() => node.evaluate((element) => element.style.transform))
    .not.toBe(initialPosition);
  await page.keyboard.press('Escape');

  const storefront = canvas.locator(
    '.react-flow__node[aria-label="storefront, Web app"]',
  );
  const database = canvas.locator(
    '.react-flow__node[aria-label="orders-db, MySQL"]',
  );
  const start = await storefront.boundingBox();
  expect(start).not.toBeNull();
  await page.mouse.move(
    start!.x + start!.width / 2,
    start!.y + start!.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    start!.x + start!.width / 2,
    start!.y + start!.height / 2 - 45,
    { steps: 12 },
  );
  await page.mouse.up();
  const moved = await storefront.evaluate((element) => element.style.transform);
  expect(moved).not.toBe('translate(0px, 0px)');

  const from = architecture.getByRole('combobox', {
    name: 'From',
    exact: true,
  });
  const to = architecture.getByRole('combobox', { name: 'To', exact: true });
  await from.selectOption({ label: 'storefront' });
  await to.selectOption({ label: 'checkout-api' });
  const add = architecture.getByRole('button', { name: 'Add connection' });
  await add.focus();
  await page.keyboard.press('Enter');
  // The port-to-port interaction uses the same validation as the accessible editor.
  const output = await node.locator('.react-flow__handle-right').boundingBox();
  const input = await database
    .locator('.react-flow__handle-left')
    .boundingBox();
  expect(output).not.toBeNull();
  expect(input).not.toBeNull();
  await page.mouse.move(
    output!.x + output!.width / 2,
    output!.y + output!.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    input!.x + input!.width / 2,
    input!.y + input!.height / 2,
    { steps: 12 },
  );
  await page.mouse.up();
  await expect(canvas.locator('.react-flow__edge')).toHaveCount(2);

  await architecture.getByRole('button', { name: 'Save layout' }).click();
  await expect(
    page.getByText('Architecture saved.', { exact: true }),
  ).toBeVisible();
  await stale.getByRole('button', { name: 'Auto-arrange' }).click();
  await stale.getByRole('button', { name: 'Save layout' }).click();
  await expect(stale.getByRole('alert')).toContainText('The project changed');
  await stale.getByRole('button', { name: 'Discard edits and reload' }).click();
  await expect(stale.locator('.react-flow__edge')).toHaveCount(2);
  await stale.close();

  await page.reload();
  await expect
    .poll(() => storefront.evaluate((element) => element.style.transform))
    .toBe(moved);
  await expect(canvas.locator('.react-flow__edge')).toHaveCount(2);
  const fit = architecture.getByRole('button', { name: 'Fit all services' });
  await fit.focus();
  await page.keyboard.press('Enter');
  const viewport = canvas.locator('.react-flow__viewport');
  const originalView = await viewport.evaluate(
    (element) => element.style.transform,
  );
  await architecture.getByRole('button', { name: 'Zoom in' }).click();
  await expect
    .poll(() => viewport.evaluate((element) => element.style.transform))
    .not.toBe(originalView);
  await fit.click();

  const evidenceDirectory = process.env.STEALTH_ARCHITECTURE_SCREENSHOTS;
  for (const theme of ['Light', 'Dark']) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole('button', { name: 'Preferences' }).click();
    await page.getByRole('button', { name: theme, exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme',
      theme.toLowerCase(),
    );
    await page.keyboard.press('Escape');
    for (const width of [320, 390, 768, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 1000 });
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        )
        .toBe(true);
      const addService = await architecture
        .getByRole('button', { name: 'Add service', exact: true })
        .boundingBox();
      const viewToggle = await architecture
        .getByRole('group', { name: 'Architecture view' })
        .boundingBox();
      expect(addService!.y + addService!.height).toBeLessThanOrEqual(
        viewToggle!.y,
      );
      const mode = width <= 700 ? 'List' : 'Canvas';
      await expect(
        architecture.getByRole('button', { name: mode, exact: true }),
      ).toHaveAttribute('aria-pressed', 'true');
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await expect(canvas.locator('.react-flow__edge')).toHaveCount(2);
    if (evidenceDirectory) {
      await fit.click();
      await architecture.screenshot({
        path: join(
          evidenceDirectory,
          `stealth-architecture-${theme.toLowerCase()}.png`,
        ),
      });
    }
  }
  await page.setViewportSize({ width: 390, height: 950 });
  await expect(canvas).toHaveCount(0);
  if (evidenceDirectory) {
    await architecture.screenshot({
      path: join(evidenceDirectory, 'stealth-architecture-mobile.png'),
    });
  }
  await architecture
    .getByRole('button', { name: 'Canvas', exact: true })
    .click();
  await expect(canvas.locator('.react-flow__edge')).toHaveCount(2);
  await architecture.getByRole('button', { name: 'List', exact: true }).click();
  await architecture
    .getByRole('button', {
      name: 'Remove connection from storefront to checkout-api',
    })
    .click();
  await architecture.getByRole('button', { name: 'Save layout' }).click();
  await expect(
    page.getByText('Architecture saved.', { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    architecture.getByRole('button', {
      name: 'Remove connection from checkout-api to orders-db',
    }),
  ).toBeVisible();
  await expect(
    architecture.getByRole('button', {
      name: 'Remove connection from storefront to checkout-api',
    }),
  ).toHaveCount(0);
});
