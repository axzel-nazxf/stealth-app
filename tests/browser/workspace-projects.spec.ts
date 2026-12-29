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
  const newProject = page.getByRole('button', { name: 'New project' });
  await newProject.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Project name')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(newProject).toBeFocused();
  await page.keyboard.press('Enter');
  await page.getByLabel('Project name').fill('my-website');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'my-website' })).toBeVisible();
  const projectURL = page.url();

  await page.getByRole('button', { name: 'Add service', exact: true }).click();
  await page.getByLabel('Service name').fill('backend');
  await page.getByLabel('Service type').selectOption('API');
  await page.getByRole('button', { name: 'Add service definition' }).click();
  await expect(
    page.getByRole('button', { name: 'Remove backend' }),
  ).toBeVisible();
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
      const toggle = tab.getByRole('button', { name: 'Toggle sidebar' });
      await toggle.click();
      await expect(
        navigation.getByRole('link', { name: 'Overview' }),
      ).toBeVisible();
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

test('landing links and theme work on a narrow screen', async ({ page }) => {
  test.skip(!baseURL, 'Set STEALTH_TEST_URL to an isolated loopback instance');
  expect(new URL(baseURL!).hostname).toBe('127.0.0.1');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(
    page.getByRole('link', { name: 'Create account' }),
  ).toHaveAttribute('href', '/sign-up');
  const status = page.getByRole('link', { name: 'System status' });
  await status.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/status$/);
  await expect(
    page.getByRole('heading', { name: 'System status' }),
  ).toBeVisible();
});
