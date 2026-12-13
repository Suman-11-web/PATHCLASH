import { chromium, expect, test } from '@playwright/test';

const APP_URL = 'http://localhost:5179/';
const API_BASE = 'http://localhost:8009/api';
const LAUNCH_OPTS = {
  headless: true,
  args: ['--single-process', '--no-zygote'],
};

test.describe('PathClash Phase 1, 2 & 3 E2E Suite', () => {
  test('Phase 1: Desktop vs Computer gameplay & legal move response', async () => {
    const browser = await chromium.launch(LAUNCH_OPTS);
    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      await page.goto(APP_URL);

      await expect(page.getByRole('heading', { name: /Play PathClash/i })).toBeVisible();
      await page.getByTestId('play-computer-btn').click();

      const board = page.getByLabel('PathClash Game Board');
      await expect(board).toBeVisible();

      const legalDots = board.locator('circle[r="6.5"]');
      await expect(legalDots.first()).toBeVisible();
      await legalDots.first().click({ force: true });

      await expect(page.getByText('2 plies')).toBeVisible({ timeout: 8000 });
    } finally {
      await browser.close();
    }
  });

  test('Phase 1: Mobile layout (390x844) has zero horizontal overflow', async () => {
    const browser = await chromium.launch(LAUNCH_OPTS);
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      await page.goto(APP_URL);
      await expect(page.getByRole('heading', { name: /Play PathClash/i })).toBeVisible();

      const lobbyOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(lobbyOverflow).toBe(false);

      await page.getByTestId('play-computer-btn').click();
      await expect(page.getByLabel('PathClash Game Board')).toBeVisible();

      const matchOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(matchOverflow).toBe(false);

      await page.getByTestId('wall-control-h').click();
      await expect(page.getByTestId('wall-control-h')).toBeVisible();
      await expect(page.getByTestId('wall-confirm-bar')).toHaveCount(0);
    } finally {
      await browser.close();
    }
  });

  test('Phase 2 & 3: Two independent browsers play online, reconnect, finish, and open Replay Studio & AI Analysis', async ({
    request,
  }) => {
    const browserA = await chromium.launch(LAUNCH_OPTS);
    const browserB = await chromium.launch(LAUNCH_OPTS);

    try {
      const ctxA = await browserA.newContext({ viewport: { width: 1280, height: 800 } });
      const ctxB = await browserB.newContext({ viewport: { width: 1280, height: 800 } });
      const pageA = await ctxA.newPage();
      const pageB = await ctxB.newPage();

      // 1. Player A creates a Private Friend Room
      await pageA.goto(APP_URL);
      await expect(pageA.getByTestId('create-friend-room-btn')).toBeEnabled();
      await pageA.getByTestId('create-friend-room-btn').click();

      const codeEl = pageA.getByTestId('room-code-display');
      await expect(codeEl).toBeVisible();
      const roomCode = (await codeEl.textContent())?.trim() ?? '';
      expect(roomCode).toHaveLength(6);

      // 2. Player B joins the room by code and clicks Ready
      await pageB.goto(APP_URL);
      await pageB.getByTestId('join-room-code-input').fill(roomCode);
      await pageB.getByTestId('join-room-submit-btn').click();

      await expect(pageB.getByTestId('room-ready-btn')).toBeVisible();
      await pageB.getByTestId('room-ready-btn').click();

      // 3. Both browsers enter OnlineMatchPage
      await expect(pageB.getByLabel('PathClash Game Board')).toBeVisible();
      await expect(pageA.getByLabel('PathClash Game Board')).toBeVisible({ timeout: 8000 });
      await expect(pageA.getByTestId('online-sync-badge')).toContainText('v1');
      await expect(pageB.getByTestId('online-sync-badge')).toContainText('v1');

      const matchId = new URL(pageA.url()).searchParams.get('match');
      expect(matchId).toBeTruthy();

      // 4. Server-authoritative invalid move rejection
      const tokenA = await pageA.evaluate(() => {
        const raw = localStorage.getItem('pathclash-auth-v1');
        return raw ? JSON.parse(raw).state.token : null;
      });
      expect(tokenA).toBeTruthy();

      const invalidRes = await request.post(`${API_BASE}/games/matches/${matchId}/move/`, {
        headers: { Authorization: `Token ${tokenA}` },
        data: { action: { type: 'pawn', to: { row: 4, col: 4 } }, expected_version: 1 },
      });
      expect(invalidRes.status()).toBe(400);

      // 5. Player A moves -> Player B receives v2
      const boardA = pageA.getByLabel('PathClash Game Board');
      await boardA.locator('circle[r="6.5"]').first().click({ force: true });

      await expect(pageA.getByTestId('online-sync-badge')).toContainText('v2');
      await expect(pageB.getByTestId('online-sync-badge')).toContainText('v2', { timeout: 6000 });
      await expect(pageB.getByText('1 plies')).toBeVisible();

      // 6. Player B moves -> Player A receives v3
      const boardB = pageB.getByLabel('PathClash Game Board');
      await expect(boardB.locator('circle[r="6.5"]').first()).toBeVisible();
      await boardB.locator('circle[r="6.5"]').first().click({ force: true });

      await expect(pageB.getByTestId('online-sync-badge')).toContainText('v3');
      await expect(pageA.getByTestId('online-sync-badge')).toContainText('v3', { timeout: 6000 });
      await expect(pageA.getByText('2 plies')).toBeVisible();

      // 7. Reconnection on reload
      await pageA.reload();
      await expect(pageA.getByLabel('PathClash Game Board')).toBeVisible();
      await expect(pageA.getByTestId('online-sync-badge')).toContainText('v3');
      await expect(pageA.getByText('2 plies')).toBeVisible();

      // 8. Resignation (with confirmation dialog) -> finished match result banner
      await pageB.getByTestId('online-resign-btn').click();
      await expect(pageB.getByTestId('resign-confirm-dialog')).toBeVisible();
      await pageB.getByTestId('confirm-resign-btn').click();
      await expect(pageB.getByTestId('online-match-result')).toBeVisible();
      await expect(pageA.getByTestId('online-match-result')).toBeVisible({ timeout: 6000 });

      // 9. Phase 3: Open Replay Studio & AI Analysis via Analyze Game + toggle privacy
      await pageA.getByTestId('analyze-game-btn').click();
      await expect(pageA.getByRole('heading', { name: /Replay Studio & AI Analysis/i })).toBeVisible();
      await expect(pageA.getByText('AI Tactical Breakdown')).toBeVisible();
      await expect(pageA.getByText('Ply 2 / 2')).toBeVisible();

      await pageA.getByTestId('replay-privacy-toggle').click();
      await expect(pageA.getByTestId('replay-privacy-toggle')).toContainText('Private Replay');
    } finally {
      await browserA.close();
      await browserB.close();
    }
  });

  test('Phase 3: Tactical Puzzles solver, hint reveal, and engine validation', async () => {
    const browser = await chromium.launch(LAUNCH_OPTS);
    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      await page.goto(APP_URL);

      await page.getByTestId('nav-puzzles').click();
      await expect(page.getByRole('heading', { name: /Tactical Puzzles/i })).toBeVisible();

      await page.getByTestId('puzzle-item-sprint-finish').click();
      await page.getByTestId('puzzle-hint-btn').click();
      await expect(page.getByText(/Move straight up to e9/i)).toBeVisible();

      const board = page.getByLabel('PathClash Game Board');
      const dots = board.locator('circle[r="6.5"]');
      await expect(dots.first()).toBeVisible();
      await dots.first().click({ force: true });

      await expect(page.getByTestId('puzzle-feedback')).toContainText('Puzzle Solved!', {
        timeout: 6000,
      });
    } finally {
      await browser.close();
    }
  });

  test('Phase 3: Leaderboards, Profile, and Mobile (390x844) zero-overflow across new views', async () => {
    const desktopBrowser = await chromium.launch(LAUNCH_OPTS);
    try {
      const dCtx = await desktopBrowser.newContext({ viewport: { width: 1280, height: 800 } });
      const dPage = await dCtx.newPage();
      await dPage.goto(APP_URL);

      await dPage.getByTestId('nav-rankings').click();
      await expect(dPage.getByRole('heading', { name: /Ranked Leaderboards/i })).toBeVisible();
      await dPage.getByTestId('leaderboard-tab-weekly').click();
      await dPage.getByTestId('leaderboard-tab-monthly').click();
      await dPage.getByTestId('leaderboard-tab-global').click();

      await dPage.getByTestId('nav-profile').click();
      await expect(dPage.getByRole('heading', { name: /Your Player Profile/i })).toBeVisible();
    } finally {
      await desktopBrowser.close();
    }

    const mobileBrowser = await chromium.launch(LAUNCH_OPTS);
    try {
      const mCtx = await mobileBrowser.newContext({ viewport: { width: 390, height: 844 } });
      const mPage = await mCtx.newPage();
      await mPage.goto(APP_URL);

      for (const testId of ['mobile-nav-rankings', 'mobile-nav-puzzles', 'mobile-nav-you', 'mobile-nav-play']) {
        await mPage.getByTestId(testId).click();
        await mPage.waitForTimeout(250);
        const overflow = await mPage.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth
        );
        expect(overflow).toBe(false);
        if (testId === 'mobile-nav-you') {
          await expect(mPage.getByTestId('mobile-you-sheet')).toBeVisible();
          // Open Board Studio from You sheet & verify zero clipped/off-screen cards
          await mPage.getByTestId('mobile-you-sheet').getByText('Board Studio').click();
          await expect(mPage.getByRole('heading', { name: /Board Studio/i })).toBeVisible();
          await mPage.waitForTimeout(250);
          const studioLayout = await mPage.evaluate(() => {
            const vw = window.innerWidth;
            const els = Array.from(document.querySelectorAll('main section, main section button, main h1'));
            const clipped = els.some((el) => el.getBoundingClientRect().right > vw + 1);
            const h1 = document.querySelector('main h1');
            const h1Width = h1 ? h1.getBoundingClientRect().width : 0;
            const tabOverflow = Array.from(document.querySelectorAll('main button')).some(
              (btn) => btn.scrollWidth > btn.clientWidth + 2
            );
            return { clipped, h1Width, tabOverflow };
          });
          expect(studioLayout.clipped).toBe(false);
          expect(studioLayout.h1Width).toBeGreaterThanOrEqual(320);
          expect(studioLayout.tabOverflow).toBe(false);
          await mPage.screenshot({ path: '/tmp/pathclash-verify/mobile-settings-page.png' });
          // Switch to Strategy Sandbox tab & verify zero overflow
          await mPage.getByTestId('sandbox-tab-btn').click();
          await expect(mPage.getByTestId('strategy-sandbox')).toBeVisible();
          const sandboxOverflow = await mPage.evaluate(
            () => document.documentElement.scrollWidth > window.innerWidth
          );
          expect(sandboxOverflow).toBe(false);
        }
      }
    } finally {
      await mobileBrowser.close();
    }
  });

  test('Phase 4: Four-Player Arena local match with AI bots & IndexedDB reload recovery', async () => {
    const browser = await chromium.launch(LAUNCH_OPTS);
    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      await page.goto(APP_URL);

      await expect(page.getByTestId('four-player-arena-section')).toBeVisible();
      await page.getByTestId('launch-local-4p-btn').click();

      const board = page.getByLabel('PathClash Game Board');
      await expect(board).toBeVisible();
      await expect(page.getByTestId('match-player-cards')).toContainText('South (P1)');
      await expect(page.getByTestId('match-player-cards')).toContainText('Bot East');

      // Make first move as South (P1)
      const dots = board.locator('circle[r="6.5"]');
      await expect(dots.first()).toBeVisible();
      await dots.first().click({ force: true });

      // Wait for at least 1 ply to be recorded & persisted to IndexedDB
      await expect(page.getByText(/[1-9]\d* plies/)).toBeVisible({ timeout: 6000 });
      await page.waitForTimeout(300);

      // Reload page and verify unfinished offline game banner appears from IndexedDB
      await page.reload();
      await expect(page.getByTestId('saved-offline-game-banner')).toBeVisible({ timeout: 6000 });
      await expect(page.getByTestId('saved-offline-game-banner')).toContainText('4P');

      // Resume the saved 4P match
      await page.getByTestId('resume-offline-game-btn').click();
      await expect(page.getByLabel('PathClash Game Board')).toBeVisible();
      await expect(page.getByText(/[1-9]\d* plies/)).toBeVisible();
    } finally {
      await browser.close();
    }
  });

  test('Phase 4: Free-Entry Tournament creation, 2-player registration, start & bracket pairing', async () => {
    const browserA = await chromium.launch(LAUNCH_OPTS);
    const browserB = await chromium.launch(LAUNCH_OPTS);
    const uniqueTitle = `Open Cup ${Date.now().toString().slice(-4)}`;

    try {
      const ctxA = await browserA.newContext({ viewport: { width: 1280, height: 800 } });
      const ctxB = await browserB.newContext({ viewport: { width: 1280, height: 800 } });
      const pageA = await ctxA.newPage();
      const pageB = await ctxB.newPage();

      // Host creates a free-entry tournament
      await pageA.goto(APP_URL);
      await pageA.getByTestId('nav-tournaments').click();
      await expect(pageA.getByRole('heading', { name: /Free-Entry Tournaments/i })).toBeVisible();

      await pageA.getByTestId('toggle-create-tournament-btn').click();
      await pageA.getByTestId('tournament-title-input').fill(uniqueTitle);
      await pageA.getByTestId('submit-create-tournament-btn').click();
      await expect(pageA.getByRole('heading', { name: uniqueTitle })).toBeVisible({ timeout: 6000 });

      // Player B opens Tournaments, joins the newly created tournament
      await pageB.goto(APP_URL);
      await pageB.getByTestId('nav-tournaments').click();
      await expect(pageB.getByText(uniqueTitle)).toBeVisible({ timeout: 6000 });
      await pageB
        .locator('div', { hasText: uniqueTitle })
        .getByRole('button', { name: 'Open Bracket' })
        .first()
        .click();

      await expect(pageB.getByTestId('tournament-join-btn')).toBeVisible();
      await pageB.getByTestId('tournament-join-btn').click();
      await expect(pageB.getByText('2/4 players')).toBeVisible({ timeout: 6000 });

      // Host refreshes and starts tournament -> Round 1 bracket paired
      await pageA.getByRole('button', { name: 'Refresh Bracket' }).click();
      await expect(pageA.getByTestId('tournament-start-btn')).toBeEnabled({ timeout: 6000 });
      await pageA.getByTestId('tournament-start-btn').click();

      await expect(pageA.getByText('Round 1')).toBeVisible({ timeout: 6000 });
      await expect(pageA.getByRole('button', { name: 'Play Match' })).toBeVisible();
    } finally {
      await browserA.close();
      await browserB.close();
    }
  });

  test('Phase 4: PWA manifest, Board Studio preview, and true offline gameplay', async ({
    request,
  }) => {
    // 1. Verify PWA manifest & icons are served
    const manifestRes = await request.get(`${APP_URL}manifest.webmanifest`);
    expect(manifestRes.status()).toBe(200);
    const manifestJson = await manifestRes.json();
    expect(manifestJson.name).toContain('PathClash');

    const iconRes = await request.get(`${APP_URL}icons/icon-192.png`);
    expect(iconRes.status()).toBe(200);

    const browser = await chromium.launch(LAUNCH_OPTS);
    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      await page.goto(APP_URL);

      // 2. Verify Board Studio live preview & apply
      await page.getByTestId('nav-settings').click();
      await expect(page.getByRole('heading', { name: /Board Studio/i })).toBeVisible();
      await expect(page.getByLabel('PathClash Game Board')).toBeVisible();

      // 3. Switch browser completely offline and verify offline notices + offline vs-Computer play
      await page.getByTestId('nav-play').click();
      await context.setOffline(true);
      await page.evaluate(() => window.dispatchEvent(new Event('offline')));

      await expect(page.getByTestId('network-status-badge')).toContainText('Offline Mode');
      await expect(page.getByTestId('lobby-offline-banner')).toBeVisible();

      // Rankings clearly indicate offline state
      await page.getByTestId('nav-rankings').click();
      await expect(page.getByTestId('rankings-offline-banner')).toBeVisible();

      // Offline vs-Computer match works seamlessly with zero network access
      await page.getByTestId('nav-play').click();
      await page.getByTestId('play-computer-btn').click();
      const board = page.getByLabel('PathClash Game Board');
      await expect(board).toBeVisible();
      await board.locator('circle[r="6.5"]').first().click({ force: true });
      await expect(page.getByText('2 plies')).toBeVisible({ timeout: 8000 });
    } finally {
      await browser.close();
    }
  });

  test('Phase 5: Four independent browser sessions play an online 4-player match', async () => {
    const b1 = await chromium.launch(LAUNCH_OPTS);
    const b2 = await chromium.launch(LAUNCH_OPTS);
    const b3 = await chromium.launch(LAUNCH_OPTS);
    const b4 = await chromium.launch(LAUNCH_OPTS);
    try {
      const p1 = await (await b1.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
      const p2 = await (await b2.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
      const p3 = await (await b3.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
      const p4 = await (await b4.newContext({ viewport: { width: 1280, height: 800 } })).newPage();

      // 1. Player 1 creates a 4-Player Private Room
      await p1.goto(APP_URL);
      await expect(p1.getByTestId('create-4p-room-btn')).toBeEnabled();
      await p1.getByTestId('create-4p-room-btn').click();

      const codeEl = p1.getByTestId('room-code-display');
      await expect(codeEl).toBeVisible({ timeout: 8000 });
      const roomCode = (await codeEl.textContent())?.trim() ?? '';
      expect(roomCode).toHaveLength(6);

      // 2. Players 2, 3, and 4 join the 4P room and mark Ready
      for (const guestPage of [p2, p3, p4]) {
        await guestPage.goto(APP_URL);
        await guestPage.getByTestId('join-room-code-input').fill(roomCode);
        await guestPage.getByTestId('join-room-submit-btn').click();
        await expect(guestPage.getByTestId('room-ready-btn')).toBeVisible({ timeout: 8000 });
        await guestPage.getByTestId('room-ready-btn').click();
      }

      // 3. All 4 independent sessions enter the live 4P match at v1
      for (const p of [p1, p2, p3, p4]) {
        await expect(p.getByLabel('PathClash Game Board')).toBeVisible({ timeout: 10000 });
        await expect(p.getByTestId('online-sync-badge')).toContainText('v1', { timeout: 8000 });
      }

      // 4. Player 1 (South) makes a legal move -> all 4 browsers sync to v2
      await p1.getByLabel('PathClash Game Board').locator('circle[r="6.5"]').first().click({
        force: true,
      });
      for (const p of [p1, p2, p3, p4]) {
        await expect(p.getByTestId('online-sync-badge')).toContainText('v2', { timeout: 8000 });
      }

      // 5. Player 2 (East) makes a legal move -> all 4 browsers sync to v3
      const p2Dots = p2.getByLabel('PathClash Game Board').locator('circle[r="6.5"]');
      await expect(p2Dots.first()).toBeVisible({ timeout: 8000 });
      await p2Dots.first().click({ force: true });
      for (const p of [p1, p2, p3, p4]) {
        await expect(p.getByTestId('online-sync-badge')).toContainText('v3', { timeout: 8000 });
      }
    } finally {
      await Promise.all([b1.close(), b2.close(), b3.close(), b4.close()]);
    }
  });

  test('Phase 5: Security headers, Super Admin RBAC enforcement, and Seasonal Rankings', async ({
    request,
  }) => {
    // 1. Unauthenticated admin access is rejected with 401
    const anonAdminRes = await request.get(`${API_BASE}/admin/overview/`);
    expect(anonAdminRes.status()).toBe(401);

    // 2. Public status returns security headers and zero private data
    const statusRes = await request.get(`${API_BASE}/auth/public-status/`);
    expect(statusRes.status()).toBe(200);
    expect(statusRes.headers()['x-content-type-options']).toBe('nosniff');
    expect(statusRes.headers()['referrer-policy']).toBe('strict-origin-when-cross-origin');

    // 3. Regular/guest player token gets 403 on admin API
    const guestRes = await request.post(`${API_BASE}/auth/guest/`);
    expect(guestRes.status()).toBe(201);
    const guestJson = await guestRes.json();
    expect(guestJson.token).toBeTruthy();

    const nonAdminRes = await request.get(`${API_BASE}/admin/overview/`, {
      headers: { Authorization: `Token ${guestJson.token}` },
    });
    expect(nonAdminRes.status()).toBe(403);

    const browser = await chromium.launch(LAUNCH_OPTS);
    try {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await page.goto(APP_URL);
      await expect(page.getByRole('heading', { name: /Play PathClash/i })).toBeVisible();

      // 4. Non-admin browser does not see Super Admin nav
      await expect(page.getByTestId('nav-admin')).toHaveCount(0);

      // 5. Seasonal Rankings tab loads cleanly
      await page.getByTestId('nav-rankings').click();
      await expect(page.getByRole('heading', { name: /Ranked Leaderboards/i })).toBeVisible();
      await page.getByTestId('leaderboard-tab-seasonal').click();
      await expect(page.getByTestId('leaderboard-tab-seasonal')).toBeVisible();
    } finally {
      await browser.close();
    }
  });

  test('Refinement: Wall preview only in wall zones, clears over cells & outside board, keyboard shortcuts', async () => {
    const browser = await chromium.launch(LAUNCH_OPTS);
    try {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await page.goto(APP_URL);
      await page.getByTestId('play-local-btn').click();

      const svg = page.getByLabel('PathClash Game Board').locator('svg');
      await expect(svg).toBeVisible();
      const box = await svg.boundingBox();
      expect(box).toBeTruthy();
      const viewSize = 9 * 52 + 8 * 12 + 52; // 616
      const toClient = (sx: number, sy: number) => ({
        x: box!.x + (sx / viewSize) * box!.width,
        y: box!.y + (sy / viewSize) * box!.height,
      });

      // 1. Hover horizontal gap between row 3 and row 4 at col 4 -> H wall preview appears
      const hPt = toClient(26 + 4 * 64 + 26, 26 + 3 * 64 + 52 + 6);
      await page.mouse.move(hPt.x, hPt.y);
      await expect(page.getByTestId('wall-preview')).toBeVisible();
      await expect(page.getByTestId('wall-preview')).toHaveAttribute('data-wall', /H$/);

      // 2. Move into center of ordinary board cell (row 4, col 4) -> preview disappears immediately
      const cellPt = toClient(26 + 4 * 64 + 26, 26 + 4 * 64 + 26);
      await page.mouse.move(cellPt.x, cellPt.y);
      await expect(page.getByTestId('wall-preview')).toHaveCount(0);

      // 3. Hover vertical gap between col 2 and col 3 at row 4 -> V wall preview appears
      const vPt = toClient(26 + 2 * 64 + 52 + 6, 26 + 4 * 64 + 26);
      await page.mouse.move(vPt.x, vPt.y);
      await expect(page.getByTestId('wall-preview')).toBeVisible();
      await expect(page.getByTestId('wall-preview')).toHaveAttribute('data-wall', /V$/);

      // 4. Move outside board -> preview disappears
      await page.mouse.move(box!.x - 20, box!.y - 20);
      await expect(page.getByTestId('wall-preview')).toHaveCount(0);

      // 5. Keyboard H / R / Escape shortcuts
      const boardDiv = page.getByLabel('PathClash Game Board');
      await boardDiv.focus();
      await page.keyboard.press('h');
      await page.keyboard.press('r');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('wall-preview')).toHaveCount(0);
    } finally {
      await browser.close();
    }
  });

  test('Refinement: Pawn drag-and-drop, invalid drop recovery, wall rotation/confirm & rapid-click guard', async () => {
    const browser = await chromium.launch(LAUNCH_OPTS);
    try {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await page.goto(APP_URL);
      await page.getByTestId('play-local-btn').click();

      const svg = page.getByLabel('PathClash Game Board').locator('svg');
      await expect(svg).toBeVisible();
      const box = await svg.boundingBox();
      const viewSize = 616;
      const toClient = (sx: number, sy: number) => ({
        x: box!.x + (sx / viewSize) * box!.width,
        y: box!.y + (sy / viewSize) * box!.height,
      });

      // P1 starts at row 8, col 4
      const startPt = toClient(26 + 4 * 64 + 26, 26 + 8 * 64 + 26);
      // Invalid drop target (row 5, col 4)
      const invalidPt = toClient(26 + 4 * 64 + 26, 26 + 5 * 64 + 26);
      await page.mouse.move(startPt.x, startPt.y);
      await page.mouse.down();
      await page.mouse.move(invalidPt.x, invalidPt.y, { steps: 6 });
      await page.mouse.up();
      await expect(page.getByText('0 plies')).toBeVisible();

      // Valid drag-and-drop to row 7, col 4
      const validPt = toClient(26 + 4 * 64 + 26, 26 + 7 * 64 + 26);
      await page.mouse.move(startPt.x, startPt.y);
      await page.mouse.down();
      await page.mouse.move(validPt.x, validPt.y, { steps: 6 });
      await page.mouse.up();
      await expect(page.getByText('1 plies')).toBeVisible();

      // Select Horizontal wall control -> click legal gap -> commits IMMEDIATELY (zero confirmation bar)
      await page.getByTestId('desktop-wall-control-h').click();
      const gapPt = toClient(26 + 3 * 64 + 26, 26 + 3 * 64 + 52 + 6);
      await page.mouse.click(gapPt.x, gapPt.y);
      await expect(page.getByTestId('wall-confirm-bar')).toHaveCount(0);
      await expect(page.getByText('2 plies')).toBeVisible();

      // Selecting Vertical wall control then clicking active pawn cancels wall mode cleanly
      await page.getByTestId('desktop-wall-control-v').click();
      const p1NowPt = toClient(26 + 4 * 64 + 26, 26 + 7 * 64 + 26);
      await page.mouse.click(p1NowPt.x, p1NowPt.y);
      await expect(page.getByText('2 plies')).toBeVisible();
    } finally {
      await browser.close();
    }
  });

  test('Refinement: Responsive zero-overflow across Mobile (320/360/390/430/844x390), Tablet (768x1024) & Desktop (1280/1440/1920)', async () => {
    const viewports = [
      { width: 320, height: 568 },
      { width: 360, height: 800 },
      { width: 390, height: 844 },
      { width: 430, height: 932 },
      { width: 844, height: 390 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
      { width: 1440, height: 900 },
      { width: 1920, height: 1080 },
    ];

    const browser = await chromium.launch(LAUNCH_OPTS);
    try {
      const ctx = await browser.newContext({ viewport: viewports[0] });
      const page = await ctx.newPage();
      await page.goto(APP_URL);
      await page.getByTestId('play-computer-btn').click();
      await expect(page.getByLabel('PathClash Game Board')).toBeVisible();

      for (const vp of viewports) {
        await page.setViewportSize(vp);
        await page.waitForTimeout(120);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth
        );
        expect(overflow, `Overflow at ${vp.width}x${vp.height}`).toBe(false);
      }
    } finally {
      await browser.close();
    }
  });

  test('PathClash 2.0: Name-only identity, collapsible sidebar, footer, Strategy Sandbox & Procedural Drills', async () => {
    const browser = await chromium.launch(LAUNCH_OPTS);
    try {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await page.goto(APP_URL);
      await expect(page.getByRole('heading', { name: /Play PathClash/i })).toBeVisible();

      // 1. Name-only identity: zero Sign In / Sign Up / Upgrade Plan buttons
      await expect(page.getByRole('button', { name: /Sign In|Sign Up|Upgrade Account|Upgrade Plan/i })).toHaveCount(0);

      // Update player display name via redesigned PlayerNameModal -> Continue as Guest
      await page.getByTestId('sidebar-identity-btn').click();
      await page.getByTestId('auth-choose-guest').click();
      const nameInput = page.getByTestId('player-name-input');
      await expect(nameInput).toBeVisible();
      await nameInput.fill('GrandmasterV2');
      await page.getByTestId('save-player-name-btn').click();
      await expect(page.getByTestId('sidebar-identity-btn')).toContainText('GrandmasterV2', { timeout: 6000 });

      // 2. Collapsible sidebar & Footer
      await page.getByTestId('sidebar-collapse-btn').click();
      await page.getByTestId('sidebar-collapse-btn').click();
      await expect(page.getByTestId('site-footer')).toBeVisible();
      await expect(page.getByTestId('footer-server-status')).toBeVisible();

      // 3. Procedural Tactical Drill Generator in Puzzles
      await page.getByTestId('nav-puzzles').click();
      await page.getByTestId('proc-drill-immediate_win').click();
      await expect(page.getByText(/Procedural/i).first()).toBeVisible({ timeout: 6000 });

      // 4. Strategy Sandbox inside Studio & launch unranked practice
      await page.getByTestId('nav-settings').click();
      await page.getByTestId('sandbox-tab-btn').click();
      await expect(page.getByTestId('strategy-sandbox')).toBeVisible();
      await page.getByTestId('sandbox-launch-practice-btn').click();
      await expect(page.getByLabel('PathClash Game Board')).toBeVisible();
    } finally {
      await browser.close();
    }
  });

  test('Architecture Fix: 4P host leaves -> atomic host migration -> 4 players ready -> 1 auto-started match', async () => {
    const b1 = await chromium.launch(LAUNCH_OPTS);
    const b2 = await chromium.launch(LAUNCH_OPTS);
    const b3 = await chromium.launch(LAUNCH_OPTS);
    const b4 = await chromium.launch(LAUNCH_OPTS);
    const b5 = await chromium.launch(LAUNCH_OPTS);
    try {
      const p1 = await (await b1.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
      const p2 = await (await b2.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
      const p3 = await (await b3.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
      const p4 = await (await b4.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
      const p5 = await (await b5.newContext({ viewport: { width: 1280, height: 800 } })).newPage();

      // 1. Original host (P1) creates a 4P room
      await p1.goto(APP_URL);
      await p1.getByTestId('create-4p-room-btn').click();
      const codeEl = p1.getByTestId('room-code-display');
      await expect(codeEl).toBeVisible({ timeout: 8000 });
      const roomCode = (await codeEl.textContent())?.trim() ?? '';
      expect(roomCode).toHaveLength(6);

      // 2. P2 joins the room
      await p2.goto(APP_URL);
      await p2.getByTestId('join-room-code-input').fill(roomCode);
      await p2.getByTestId('join-room-submit-btn').click();
      await expect(p2.getByTestId('room-ready-btn')).toBeVisible({ timeout: 8000 });

      // 3. Original host (P1) explicitly leaves via confirmation dialog -> host migrates to P2
      await p1.getByTestId('room-leave-btn').click();
      await expect(p1.getByTestId('leave-room-confirm-dialog')).toBeVisible();
      await p1.getByTestId('confirm-leave-room-btn').click();
      await expect(p1.getByRole('heading', { name: /Play PathClash/i })).toBeVisible({ timeout: 6000 });

      // P2 sees Host Migrated banner
      await expect(p2.getByTestId('host-migrated-banner')).toBeVisible({ timeout: 8000 });

      // 4. P3, P4, and P5 join the room (filling all 4 seats without original host P1)
      for (const guestPage of [p3, p4, p5]) {
        await guestPage.goto(APP_URL);
        await guestPage.getByTestId('join-room-code-input').fill(roomCode);
        await guestPage.getByTestId('join-room-submit-btn').click();
        await expect(guestPage.getByTestId('room-ready-btn')).toBeVisible({ timeout: 8000 });
      }

      // 5. All 4 active players mark Ready -> match starts automatically with zero dependency on P1
      for (const activePage of [p2, p3, p4, p5]) {
        await activePage.getByTestId('room-ready-btn').click();
      }

      const matchIds = new Set<string>();
      for (const activePage of [p2, p3, p4, p5]) {
        await expect(activePage.getByLabel('PathClash Game Board')).toBeVisible({ timeout: 10000 });
        await expect(activePage.getByTestId('online-sync-badge')).toContainText('v1', { timeout: 8000 });
        const mid = new URL(activePage.url()).searchParams.get('match');
        expect(mid).toBeTruthy();
        matchIds.add(mid!);
      }
      // Exactly 1 match created for all 4 players
      expect(matchIds.size).toBe(1);
    } finally {
      await Promise.all([b1.close(), b2.close(), b3.close(), b4.close(), b5.close()]);
    }
  });

  test('Gameplay Fix: Explicit H-Wall & V-Wall inventory drag with FloatingWallGhost & board state machine', async () => {
    const browser = await chromium.launch(LAUNCH_OPTS);
    try {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await page.goto(APP_URL);
      await page.getByTestId('play-local-btn').click();

      const board = page.getByTestId('game-board');
      const svg = board.locator('svg');
      await expect(svg).toBeVisible();
      await expect(board).toHaveAttribute('data-interaction-state', 'IDLE');

      const box = await svg.boundingBox();
      expect(box).toBeTruthy();
      const viewSize = 616;
      const toClient = (sx: number, sy: number) => ({
        x: box!.x + (sx / viewSize) * box!.width,
        y: box!.y + (sy / viewSize) * box!.height,
      });

      // Distraction-free desktop match: global sidebar is hidden
      await expect(page.getByTestId('desktop-sidebar')).toHaveCount(0);

      // 1. Drag unified Horizontal wall control onto board -> commits immediately (zero confirm bar)
      const hBtn = page.getByTestId('desktop-wall-control-h');
      await expect(hBtn).toBeVisible();
      const hBtnBox = await hBtn.boundingBox();
      const hDrop = toClient(26 + 3 * 64 + 26, 26 + 3 * 64 + 52 + 6);

      await page.mouse.move(hBtnBox!.x + hBtnBox!.width / 2, hBtnBox!.y + hBtnBox!.height / 2);
      await page.mouse.down();
      await page.mouse.move(hDrop.x, hDrop.y, { steps: 8 });
      await expect(page.getByTestId('floating-wall-ghost')).toBeVisible();
      await expect(page.getByTestId('floating-wall-ghost')).toHaveAttribute('data-orientation', 'H');
      await expect(board).toHaveAttribute('data-interaction-state', 'WALL_DRAGGING');
      await page.mouse.up();

      await expect(page.getByText('1 plies')).toBeVisible({ timeout: 5000 });
      await expect(page.getByTestId('floating-wall-ghost')).toHaveCount(0);
      await expect(page.getByTestId('wall-confirm-bar')).toHaveCount(0);

      // 2. Drag unified Vertical wall control for Player 2 -> commits immediately
      const vBtn = page.getByTestId('desktop-wall-control-v');
      await expect(vBtn).toBeVisible();
      const vBtnBox = await vBtn.boundingBox();
      const vDrop = toClient(26 + 2 * 64 + 52 + 6, 26 + 4 * 64 + 26);

      await page.mouse.move(vBtnBox!.x + vBtnBox!.width / 2, vBtnBox!.y + vBtnBox!.height / 2);
      await page.mouse.down();
      await page.mouse.move(vDrop.x, vDrop.y, { steps: 8 });
      await expect(page.getByTestId('floating-wall-ghost')).toHaveAttribute('data-orientation', 'V');
      await page.mouse.up();

      await expect(page.getByText('2 plies')).toBeVisible({ timeout: 5000 });
      await page.screenshot({ path: '/tmp/pathclash-verify/desktop-match.png' });
    } finally {
      await browser.close();
    }
  });

  test('UI/UX Fix: Desktop sticky sidebar stays pinned on scroll & MobileFloatingNav scroll/sheet/gameplay-hide', async () => {
    // 1. Desktop sticky sidebar verification at 1440x900
    const dBrowser = await chromium.launch(LAUNCH_OPTS);
    try {
      const dCtx = await dBrowser.newContext({ viewport: { width: 1440, height: 900 } });
      const dPage = await dCtx.newPage();
      await dPage.goto(APP_URL);
      await expect(dPage.getByTestId('desktop-sidebar')).toBeVisible();

      await dPage.evaluate(() => window.scrollTo(0, 650));
      await dPage.waitForTimeout(200);
      const sidebarTop = await dPage.getByTestId('desktop-sidebar').evaluate(
        (el) => Math.abs(Math.round(el.getBoundingClientRect().top))
      );
      expect(sidebarTop).toBe(0);
      await dPage.screenshot({ path: '/tmp/pathclash-verify/desktop-lobby-scrolled.png' });
    } finally {
      await dBrowser.close();
    }

    // 2. MobileFloatingNav verification at 390x844
    const mBrowser = await chromium.launch(LAUNCH_OPTS);
    try {
      const mCtx = await mBrowser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      const mPage = await mCtx.newPage();
      await mPage.goto(APP_URL);

      const nav = mPage.getByTestId('mobile-floating-nav');
      await expect(nav).toBeVisible();
      await expect(nav).toHaveAttribute('data-hidden', 'false');
      await mPage.screenshot({ path: '/tmp/pathclash-verify/mobile-lobby-nav.png' });

      // Scroll down -> hides, then auto-reveals after scroll stops
      await mPage.evaluate(() => window.scrollTo(0, 500));
      await mPage.waitForTimeout(60);
      await expect(nav).toHaveAttribute('data-hidden', 'true');
      await mPage.waitForTimeout(420);
      await expect(nav).toHaveAttribute('data-hidden', 'false');

      // Central violet Arena button opens quick-action sheet
      await mPage.getByTestId('mobile-nav-arena').click();
      await expect(mPage.getByTestId('mobile-arena-sheet')).toBeVisible();
      await mPage.waitForTimeout(350);
      await mPage.screenshot({ path: '/tmp/pathclash-verify/mobile-arena-sheet.png' });

      // Launch vs PathBot from Arena sheet -> MobileFloatingNav auto-hides during gameplay
      await mPage.getByTestId('mobile-arena-sheet').getByText('vs PathBot').click();
      await expect(mPage.getByLabel('PathClash Game Board')).toBeVisible();
      await expect(mPage.getByTestId('mobile-floating-nav')).toHaveCount(0);
    } finally {
      await mBrowser.close();
    }
  });

  test('Section 23: Victory & Defeat modals, no stale turn indicator, dismiss/reopen, and complete online rematch lifecycle', async () => {
    const browserA = await chromium.launch(LAUNCH_OPTS);
    const browserB = await chromium.launch(LAUNCH_OPTS);
    try {
      const ctxA = await browserA.newContext({ viewport: { width: 1280, height: 800 } });
      const ctxB = await browserB.newContext({ viewport: { width: 1280, height: 800 } });
      const pageA = await ctxA.newPage();
      const pageB = await ctxB.newPage();

      // 1. Create & join a private friend room
      await pageA.goto(APP_URL);
      await pageA.getByTestId('create-friend-room-btn').click();
      const codeEl = pageA.getByTestId('room-code-display');
      await expect(codeEl).toBeVisible({ timeout: 8000 });
      const roomCode = (await codeEl.textContent())?.trim() ?? '';

      await pageB.goto(APP_URL);
      await pageB.getByTestId('join-room-code-input').fill(roomCode);
      await pageB.getByTestId('join-room-submit-btn').click();
      await expect(pageB.getByTestId('room-ready-btn')).toBeVisible({ timeout: 8000 });
      await pageB.getByTestId('room-ready-btn').click();

      await expect(pageA.getByLabel('PathClash Game Board')).toBeVisible({ timeout: 10000 });
      await expect(pageB.getByLabel('PathClash Game Board')).toBeVisible({ timeout: 10000 });
      const match1Id = new URL(pageA.url()).searchParams.get('match');
      expect(match1Id).toBeTruthy();

      // 2. Make 1 move by Player A so stats show real plies
      await pageA.getByLabel('PathClash Game Board').locator('circle[r="6.5"]').first().click({
        force: true,
      });
      await expect(pageB.getByTestId('online-sync-badge')).toContainText('v2', { timeout: 6000 });

      // 3. Player B resigns -> Player A gets Victory modal (with confetti), Player B gets Defeat modal (zero confetti)
      await pageB.getByTestId('online-resign-btn').click();
      await pageB.getByTestId('confirm-resign-btn').click();

      const modalA = pageA.getByTestId('online-match-result');
      const modalB = pageB.getByTestId('online-match-result');
      await expect(modalA).toBeVisible({ timeout: 8000 });
      await expect(modalB).toBeVisible({ timeout: 8000 });

      // Victory vs Defeat visual separation
      await expect(modalA).toHaveAttribute('data-outcome', 'victory');
      await expect(modalA).toContainText('VICTORY!');
      await expect(pageA.getByTestId('victory-confetti')).toBeVisible();

      await expect(modalB).toHaveAttribute('data-outcome', 'defeat');
      await expect(modalB).toContainText('DEFEAT');
      await expect(modalB).toContainText('Every match is a lesson.');
      await expect(pageB.getByTestId('victory-confetti')).toHaveCount(0);

      // Capture desktop Victory & Defeat modal screenshots
      await pageA.waitForTimeout(350);
      await pageA.screenshot({ path: '/tmp/pathclash-verify/after-desktop-victory.png' });
      await pageB.screenshot({ path: '/tmp/pathclash-verify/after-desktop-defeat.png' });

      // 4. Dismiss modal with Escape -> verify "Match Complete" header (no stale Opponent's Turn) + compact banner
      await pageA.keyboard.press('Escape');
      await expect(modalA).toHaveCount(0);
      await expect(pageA.getByTestId('desktop-turn-status')).toContainText('Match Complete');
      await expect(pageA.getByTestId('match-complete-banner')).toBeVisible();

      // Board input is completely disabled after completion (no legal move dots)
      await expect(pageA.getByLabel('PathClash Game Board').locator('circle[r="6.5"]')).toHaveCount(0);

      // Reopen via "View Results" -> confetti MUST NOT replay
      await pageA.getByTestId('view-results-btn').click();
      await expect(modalA).toBeVisible();
      await expect(pageA.getByTestId('victory-confetti')).toHaveCount(0);

      // 5. Complete server-authoritative rematch lifecycle: request -> cancel -> request -> decline -> request -> accept
      await pageA.getByTestId('online-rematch-btn').click();
      await expect(pageA.getByTestId('rematch-cancel-btn')).toBeVisible({ timeout: 6000 });
      await pageA.getByTestId('rematch-cancel-btn').click();
      await expect(pageA.getByTestId('online-rematch-btn')).toBeVisible({ timeout: 6000 });

      // Request again -> Player B declines
      await pageA.getByTestId('online-rematch-btn').click();
      await expect(pageB.getByTestId('rematch-decline-btn')).toBeVisible({ timeout: 6000 });
      await pageB.getByTestId('rematch-decline-btn').click();
      await expect(pageB.getByTestId('rematch-status-msg')).toContainText(/declined/i, { timeout: 6000 });

      // Request again -> Player B accepts -> both browsers transition into 1 new match at v1
      await pageA.getByTestId('online-rematch-btn').click();
      await expect(pageB.getByTestId('rematch-accept-btn')).toBeVisible({ timeout: 6000 });
      await pageB.getByTestId('rematch-accept-btn').click();

      await expect(modalB).toHaveCount(0, { timeout: 8000 });
      await expect(modalA).toHaveCount(0, { timeout: 8000 });
      await expect(pageA.getByTestId('online-sync-badge')).toContainText('v1', { timeout: 8000 });
      await expect(pageB.getByTestId('online-sync-badge')).toContainText('v1', { timeout: 8000 });

      const match2IdA = new URL(pageA.url()).searchParams.get('match');
      const match2IdB = new URL(pageB.url()).searchParams.get('match');
      expect(match2IdA).toBeTruthy();
      expect(match2IdA).toBe(match2IdB);
      expect(match2IdA).not.toBe(match1Id);
    } finally {
      await browserA.close();
      await browserB.close();
    }
  });

  test('Section 23: Draw modal, local Watch Replay / Analyze Game, and Mobile Portrait & Landscape result modals', async () => {
    const mBrowser = await chromium.launch(LAUNCH_OPTS);
    try {
      // 1. Mobile Portrait (390x844) local 2P: make 1 move, resign -> result modal fits viewport with zero overflow
      const mCtx = await mBrowser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      const mPage = await mCtx.newPage();
      await mPage.goto(APP_URL);
      await mPage.getByTestId('play-local-btn').click();
      await expect(mPage.getByLabel('PathClash Game Board')).toBeVisible();

      // Make 1 move in local 2P
      await mPage.getByLabel('PathClash Game Board').locator('circle[r="6.5"]').first().click({
        force: true,
      });
      await expect(mPage.getByTestId('mobile-turn-status')).toContainText('Player 2');

      // Resign via mobile bottom bar -> local winner modal opens automatically without scrolling
      await mPage.getByRole('button', { name: 'Resign' }).click();
      await mPage.getByTestId('confirm-resign-btn').click();

      const mModal = mPage.getByTestId('online-match-result');
      await expect(mModal).toBeVisible({ timeout: 6000 });
      await expect(mModal).toHaveAttribute('data-outcome', 'local_winner');

      const portraitOverflow = await mPage.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(portraitOverflow).toBe(false);
      await mPage.waitForTimeout(350);
      await mPage.screenshot({ path: '/tmp/pathclash-verify/after-mobile-portrait-victory.png' });

      // Dismiss modal on mobile -> verify mobile top bar shows "Match Complete" (not Opponent's Turn)
      await mPage.getByTestId('close-result-modal-btn').click();
      await expect(mModal).toHaveCount(0);
      await expect(mPage.getByTestId('mobile-turn-status')).toContainText('Match Complete');
      await expect(mPage.getByTestId('match-complete-banner')).toBeVisible();

      // Reopen in Mobile Landscape (844x390) -> verify zero overflow & screenshot
      await mPage.setViewportSize({ width: 844, height: 390 });
      await mPage.getByTestId('view-results-btn').click();
      await expect(mModal).toBeVisible();
      const landscapeOverflow = await mPage.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(landscapeOverflow).toBe(false);
      await mPage.waitForTimeout(250);
      await mPage.screenshot({ path: '/tmp/pathclash-verify/after-mobile-landscape-victory.png' });

      // Watch Replay opens Replay Studio directly for local match
      await mPage.getByTestId('online-open-replay-btn').click();
      await expect(mPage.getByRole('heading', { name: /Replay Studio & AI Analysis/i })).toBeVisible({
        timeout: 6000,
      });
    } finally {
      await mBrowser.close();
    }

    // 2. Desktop Draw result verification (zero confetti, DRAW headline)
    const dBrowser = await chromium.launch(LAUNCH_OPTS);
    try {
      const dCtx = await dBrowser.newContext({ viewport: { width: 1280, height: 800 } });
      const dPage = await dCtx.newPage();
      await dPage.goto(APP_URL);
      await dPage.getByTestId('play-local-btn').click();
      await dPage.getByRole('button', { name: 'Draw', exact: true }).click();
      const drawModal = dPage.getByTestId('online-match-result');
      await expect(drawModal).toBeVisible({ timeout: 6000 });
      await expect(drawModal).toHaveAttribute('data-outcome', 'draw');
      await expect(drawModal).toContainText('DRAW');
      await expect(dPage.getByTestId('victory-confetti')).toHaveCount(0);
    } finally {
      await dBrowser.close();
    }
  });

  test('Quick Play Bugfix: Mobile searches then Mac clicks Quick Play -> BOTH enter exact same live match immediately', async () => {
    const mobileBrowser = await chromium.launch(LAUNCH_OPTS);
    const macBrowser = await chromium.launch(LAUNCH_OPTS);
    try {
      const mobileCtx = await mobileBrowser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      const macCtx = await macBrowser.newContext({ viewport: { width: 1280, height: 800 } });
      const mobilePage = await mobileCtx.newPage();
      const macPage = await macCtx.newPage();

      // 1. Mobile opens Lobby and clicks Quick Play -> searching banner appears
      await mobilePage.goto(`${APP_URL}?debug=1`);
      await expect(mobilePage.getByTestId('hero-quick-play-btn')).toBeEnabled({ timeout: 8000 });
      await mobilePage.getByTestId('hero-quick-play-btn').click();
      await expect(mobilePage.getByText(/Searching for Quick Play opponent/i)).toBeVisible({
        timeout: 6000,
      });

      // 2. Mac opens Lobby and clicks Quick Play -> BOTH Mac and Mobile MUST immediately enter the SAME live match
      await macPage.goto(`${APP_URL}?debug=1`);
      await expect(macPage.getByTestId('hero-quick-play-btn')).toBeEnabled({ timeout: 8000 });
      await macPage.getByTestId('hero-quick-play-btn').click();

      // Mac transitions immediately (zero stuck searching banner!)
      await expect(macPage.getByLabel('PathClash Game Board')).toBeVisible({ timeout: 8000 });
      await expect(macPage.getByText(/Searching for Quick Play opponent/i)).toHaveCount(0);
      await expect(macPage.getByTestId('online-sync-badge')).toContainText('v1', { timeout: 6000 });

      // Mobile transitions via queue poller into the EXACT SAME match
      await expect(mobilePage.getByLabel('PathClash Game Board')).toBeVisible({ timeout: 8000 });
      await expect(mobilePage.getByTestId('online-sync-badge')).toContainText('v1', { timeout: 6000 });

      const mobileMatchId = new URL(mobilePage.url()).searchParams.get('match');
      const macMatchId = new URL(macPage.url()).searchParams.get('match');
      expect(mobileMatchId).toBeTruthy();
      expect(macMatchId).toBe(mobileMatchId);

      // 3. Mobile (Player 1) makes first move -> Mac sees v2 -> Mac moves -> Mobile sees v3
      await mobilePage
        .getByLabel('PathClash Game Board')
        .locator('circle[r="6.5"]')
        .first()
        .click({ force: true });
      await expect(mobilePage.getByTestId('online-sync-badge')).toContainText('v2', { timeout: 6000 });
      await expect(macPage.getByTestId('online-sync-badge')).toContainText('v2', { timeout: 6000 });

      const macDots = macPage.getByLabel('PathClash Game Board').locator('circle[r="6.5"]');
      await expect(macDots.first()).toBeVisible({ timeout: 6000 });
      await macDots.first().click({ force: true });
      await expect(macPage.getByTestId('online-sync-badge')).toContainText('v3', { timeout: 6000 });
      await expect(mobilePage.getByTestId('online-sync-badge')).toContainText('v3', { timeout: 6000 });

      // 4. Reload Mac WITHOUT query string -> ActiveSessionView recovers the exact same live match!
      await macPage.goto(APP_URL);
      await expect(macPage.getByLabel('PathClash Game Board')).toBeVisible({ timeout: 8000 });
      await expect(macPage.getByTestId('online-sync-badge')).toContainText('v3', { timeout: 6000 });

      // Clean up match so it does not linger
      await macPage.getByTestId('online-resign-btn').click();
      await macPage.getByTestId('confirm-resign-btn').click();
      await expect(macPage.getByTestId('online-match-result')).toBeVisible({ timeout: 6000 });
    } finally {
      await mobileBrowser.close();
      await macBrowser.close();
    }
  });

  test('Critical Fixes: Copy buttons, Footer scroll-to-top, Light/Dark contrast, Dual Guest+Email Auth, Zero-Email Rankings & Support Contacts', async () => {
    const browser = await chromium.launch(LAUNCH_OPTS);
    const pageErrors: string[] = [];
    const uniqueEmail = `champ_${Date.now()}@example.com`;
    const uniqueName = `Champ${Date.now().toString().slice(-4)}`;

    try {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      page.on('pageerror', (err) => pageErrors.push(err.message));

      await page.goto(APP_URL);
      await expect(page.getByRole('heading', { name: /Play PathClash/i })).toBeVisible();

      // 1. Footer shows exact support email & Instagram
      await expect(page.getByTestId('footer-support-email')).toContainText('sumanofficial.dev@gmail.com');
      await expect(page.getByTestId('footer-support-instagram')).toContainText('__suman._.007');

      // 2. Scroll to footer, click Contact -> page opens at top (scrollY === 0)
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(150);
      const scrolledDown = await page.evaluate(() => window.scrollY);
      expect(scrolledDown).toBeGreaterThan(100);

      await page.getByTestId('footer-link-contact').click();
      await expect(page.getByTestId('support-contact-cards')).toBeVisible({ timeout: 6000 });
      const scrollAfterContact = await page.evaluate(() => window.scrollY);
      expect(scrollAfterContact).toBe(0);

      // 3. Copy buttons on Contact page work and show "Copied!"
      await page.getByTestId('copy-support-email-btn').click();
      await expect(page.getByTestId('copy-support-email-btn')).toContainText('Copied!');
      await page.getByTestId('copy-support-instagram-btn').click();
      await expect(page.getByTestId('copy-support-instagram-btn')).toContainText('Copied!');

      // 4. Footer Report & Feature Request link scrolls to top and shows New Feature Request option
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(100);
      await page.getByTestId('footer-link-report').click();
      await expect(page.getByTestId('report-copy-email-btn')).toBeVisible({ timeout: 6000 });
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await page.getByTestId('report-copy-email-btn').click();
      await expect(page.getByTestId('report-copy-email-btn')).toContainText('Copied!');

      // 5. Default Light Mode + Dark Mode toggle text visibility check
      await expect(page.locator('html')).toHaveClass(/light/);
      const lightBodyColor = await page.evaluate(() => getComputedStyle(document.body).color);
      // #0B1220 -> rgb(11, 18, 32) — dark readable ink in default Light mode
      expect(lightBodyColor).toBe('rgb(11, 18, 32)');

      await page.getByTitle('Switch to Dark Mode').click();
      await expect(page.locator('html')).not.toHaveClass(/light/);
      await expect(page.locator('html')).toHaveClass(/dark/);
      const darkBodyColor = await page.evaluate(() => getComputedStyle(document.body).color);
      expect(darkBodyColor).toBe('rgb(241, 245, 249)');

      // Switch back to Light Mode to verify bidirectional toggle
      await page.getByTitle('Switch to Light Mode').click();
      await expect(page.locator('html')).toHaveClass(/light/);

      // 6. Redesigned Auth: Chooser (no 3-tab bar) -> Create Account -> Account Menu -> Sign Out -> Log In
      await page.getByTestId('sidebar-identity-btn').click();
      await expect(page.getByTestId('auth-choose-view')).toBeVisible();
      await expect(page.getByTestId('auth-tab-guest')).toHaveCount(0);
      await page.screenshot({ path: '/tmp/pathclash-verify/auth-chooser.png' });

      await page.getByTestId('auth-choose-register').click();
      await page.getByTestId('register-name-input').fill(uniqueName);
      await page.getByTestId('register-email-input').fill(uniqueEmail);
      await page.getByTestId('register-password-input').fill('StrongPass123!');
      await page.getByTestId('toggle-register-password').click();
      await expect(page.getByTestId('register-password-input')).toHaveAttribute('type', 'text');
      await page.getByTestId('submit-email-register-btn').click();

      await expect(page.getByTestId('sidebar-identity-btn')).toContainText(uniqueName, { timeout: 6000 });

      // Reopen modal -> verify Permanent Account Menu (Profile, Match History, Account Settings, Change Password, Sign Out)
      await page.getByTestId('sidebar-identity-btn').click();
      await expect(page.getByTestId('permanent-account-menu')).toBeVisible();
      await expect(page.getByTestId('permanent-account-banner')).toContainText(uniqueEmail);
      await expect(page.getByTestId('account-menu-profile')).toBeVisible();
      await expect(page.getByTestId('account-menu-history')).toBeVisible();
      await expect(page.getByTestId('account-menu-settings')).toBeVisible();
      await expect(page.getByTestId('account-menu-password')).toBeVisible();
      await page.screenshot({ path: '/tmp/pathclash-verify/account-menu.png' });

      await page.getByTestId('account-logout-btn').click();
      await expect(page.getByTestId('permanent-account-menu')).toHaveCount(0);

      // Sign back in via Log In view
      await page.getByTestId('sidebar-identity-btn').click();
      await page.getByTestId('auth-choose-login').click();
      await page.getByTestId('login-email-input').fill(uniqueEmail);
      await page.getByTestId('login-password-input').fill('StrongPass123!');
      await page.getByTestId('submit-email-login-btn').click();
      await expect(page.getByTestId('sidebar-identity-btn')).toContainText(uniqueName, { timeout: 6000 });

      // 7. Rankings page shows Name & Pts ONLY — ZERO email visibility
      await page.getByTestId('nav-rankings').click();
      await expect(page.getByTestId('rankings-table')).toBeVisible({ timeout: 6000 });
      const rankingsText = await page.getByTestId('rankings-table').innerText();
      expect(rankingsText).toContain('NAME');
      expect(rankingsText).toContain('PTS');
      expect(rankingsText).not.toContain('@example.com');
      expect(rankingsText).not.toContain(uniqueEmail);

      // 8. Room Waiting Copy Room Code & Copy Invite Link buttons work
      await page.getByTestId('nav-play').click();
      await page.getByTestId('create-friend-room-btn').click();
      await expect(page.getByTestId('room-code-display')).toBeVisible({ timeout: 8000 });
      await page.getByRole('button', { name: /Copy Room Code/i }).click();
      await expect(page.getByRole('button', { name: /Code Copied/i })).toBeVisible();
      await page.getByRole('button', { name: /Copy Invite Link/i }).click();
      await expect(page.getByRole('button', { name: /Invite Link Copied/i })).toBeVisible();

      expect(pageErrors).toEqual([]);
    } finally {
      await browser.close();
    }
  });

  test('Redesign Verification: Profile Badge Color, Token-Rotating Password Change & Compact Mobile Immediate Wall Placement', async () => {
    const browser = await chromium.launch(LAUNCH_OPTS);
    const uniqueEmail = `rotate_${Date.now()}@example.com`;
    const uniqueName = `Rotate${Date.now().toString().slice(-4)}`;
    try {
      const dCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const dPage = await dCtx.newPage();
      await dPage.goto(APP_URL);
      await dPage.getByTestId('sidebar-identity-btn').click();
      await dPage.getByTestId('auth-choose-register').click();
      await dPage.getByTestId('register-name-input').fill(uniqueName);
      await dPage.getByTestId('register-email-input').fill(uniqueEmail);
      await dPage.getByTestId('register-password-input').fill('InitialPass123!');
      await dPage.getByTestId('submit-email-register-btn').click();
      await expect(dPage.getByTestId('sidebar-identity-btn')).toContainText(uniqueName, { timeout: 6000 });

      await dPage.getByTestId('sidebar-identity-btn').click();
      await dPage.getByTestId('account-menu-settings').click();
      await expect(dPage.getByTestId('profile-badge-color-section')).toBeVisible({ timeout: 6000 });
      await dPage.getByTestId('badge-swatch-22C55E').click();
      await expect(dPage.getByTestId('profile-action-msg')).toContainText('Badge color updated');

      await dPage.getByTestId('current-password-input').fill('InitialPass123!');
      await dPage.getByTestId('new-password-input').fill('RotatedPass456!');
      await dPage.getByTestId('update-password-btn').click();
      await expect(dPage.getByTestId('profile-action-msg')).toContainText('Password updated', { timeout: 6000 });

      await dPage.reload();
      await expect(dPage.getByTestId('sidebar-identity-btn')).toContainText(uniqueName, { timeout: 6000 });
    } finally {
      await browser.close();
    }

    const mBrowser = await chromium.launch(LAUNCH_OPTS);
    try {
      const mCtx = await mBrowser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      const mPage = await mCtx.newPage();
      await mPage.goto(APP_URL);
      await mPage.getByTestId('play-local-btn').click();

      const board = mPage.getByTestId('game-board');
      const svg = board.locator('svg');
      await expect(svg).toBeVisible();
      await expect(mPage.getByTestId('wall-control-h')).toBeVisible();
      await expect(mPage.getByTestId('wall-control-v')).toBeVisible();
      await expect(mPage.getByTestId('wall-confirm-bar')).toHaveCount(0);

      const overflow = await mPage.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflow).toBe(false);
      await mPage.screenshot({ path: '/tmp/pathclash-verify/mobile-compact-match.png' });

      const box = await svg.boundingBox();
      const viewSize = 616;
      const toClient = (sx: number, sy: number) => ({
        x: box!.x + (sx / viewSize) * box!.width,
        y: box!.y + (sy / viewSize) * box!.height,
      });

      await mPage.getByTestId('wall-control-h').click();
      const hGap = toClient(26 + 3 * 64 + 26, 26 + 3 * 64 + 52 + 6);
      await mPage.mouse.click(hGap.x, hGap.y);
      await expect(mPage.getByTestId('wall-confirm-bar')).toHaveCount(0);
      await expect(mPage.getByTestId('walls-remaining-0').first()).toHaveText('9/10', { timeout: 5000 });
      await expect(mPage.getByTestId('mobile-turn-status')).toContainText('Player 2');

      const vBtn = mPage.getByTestId('wall-control-v');
      const vBox = await vBtn.boundingBox();
      await mPage.mouse.move(vBox!.x + vBox!.width / 2, vBox!.y + vBox!.height / 2);
      await mPage.mouse.down();
      await mPage.mouse.move(10, 10, { steps: 6 });
      await mPage.mouse.up();
      await expect(mPage.getByTestId('walls-remaining-1').first()).toHaveText('10/10');
      await expect(mPage.getByTestId('mobile-turn-status')).toContainText('Player 2');
    } finally {
      await mBrowser.close();
    }
  });

  test('Mobile Touch Regression: Genuine touch tap/drag H & V walls, pawn drag, invalid drops & rotated-board coordinates', async () => {
    const dispatchTouchDrag = async (
      cdp: Awaited<ReturnType<import('@playwright/test').BrowserContext['newCDPSession']>>,
      page: import('@playwright/test').Page,
      startX: number,
      startY: number,
      endX: number,
      endY: number,
      steps = 12
    ) => {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: Math.round(startX), y: Math.round(startY), id: 1 }],
      });
      for (let s = 1; s <= steps; s++) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [
            {
              x: Math.round(startX + ((endX - startX) * s) / steps),
              y: Math.round(startY + ((endY - startY) * s) / steps),
              id: 1,
            },
          ],
        });
        await page.waitForTimeout(16);
      }
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [],
      });
    };

    // Part A: Local 2P genuine touch tap & drag for H/V walls, pawn drag, and invalid drop rejection
    const mBrowser = await chromium.launch(LAUNCH_OPTS);
    try {
      const mCtx = await mBrowser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        deviceScaleFactor: 3,
      });
      const mPage = await mCtx.newPage();
      const cdp = await mCtx.newCDPSession(mPage);

      await mPage.goto(APP_URL);
      await mPage.getByTestId('play-local-btn').tap();

      const board = mPage.getByTestId('game-board');
      const svg = board.locator('svg');
      await expect(svg).toBeVisible();
      await expect(mPage.getByTestId('wall-confirm-bar')).toHaveCount(0);

      await mPage.evaluate(() => {
        (window as unknown as { __touchPtrs: string[] }).__touchPtrs = [];
        window.addEventListener(
          'pointerdown',
          (e: PointerEvent) => {
            (window as unknown as { __touchPtrs: string[] }).__touchPtrs.push(e.pointerType);
          },
          true
        );
      });

      const box = await svg.boundingBox();
      expect(box).toBeTruthy();
      const viewSize = 616;
      const toClient = (sx: number, sy: number) => ({
        x: box!.x + (sx / viewSize) * box!.width,
        y: box!.y + (sy / viewSize) * box!.height,
      });

      // 1. P1: Horizontal wall TAP placement -> immediate commit, 10/10 -> 9/10, turn -> Player 2
      await mPage.getByTestId('wall-control-h').tap();
      const hTapGap = toClient(26 + 1 * 64 + 26, 26 + 2 * 64 + 52 + 6);
      await mPage.touchscreen.tap(hTapGap.x, hTapGap.y);
      await expect(mPage.getByTestId('wall-confirm-bar')).toHaveCount(0);
      await expect(mPage.getByTestId('walls-remaining-0').first()).toHaveText('9/10', { timeout: 5000 });
      await expect(mPage.getByTestId('mobile-turn-status')).toContainText('Player 2');

      // 2. P2: Vertical wall TAP placement -> immediate commit, 10/10 -> 9/10, turn -> Player 1
      await mPage.getByTestId('wall-control-v').tap();
      const vTapGap = toClient(26 + 1 * 64 + 52 + 6, 26 + 5 * 64 + 26);
      await mPage.touchscreen.tap(vTapGap.x, vTapGap.y);
      await expect(mPage.getByTestId('wall-confirm-bar')).toHaveCount(0);
      await expect(mPage.getByTestId('walls-remaining-1').first()).toHaveText('9/10', { timeout: 5000 });
      await expect(mPage.getByTestId('mobile-turn-status')).toContainText('Player 1');

      // 3. P1: Horizontal wall DRAG placement (with +40px finger-lift compensation) -> 9/10 -> 8/10
      const hBtnBox = await mPage.getByTestId('wall-control-h').boundingBox();
      const hDragGap = toClient(26 + 5 * 64 + 26, 26 + 3 * 64 + 52 + 6);
      await dispatchTouchDrag(
        cdp,
        mPage,
        hBtnBox!.x + hBtnBox!.width / 2,
        hBtnBox!.y + hBtnBox!.height / 2,
        hDragGap.x,
        hDragGap.y + 40
      );
      await expect(mPage.getByTestId('wall-confirm-bar')).toHaveCount(0);
      await expect(mPage.getByTestId('walls-remaining-0').first()).toHaveText('8/10', { timeout: 5000 });
      await expect(mPage.getByTestId('mobile-turn-status')).toContainText('Player 2');

      // 4. P2: Vertical wall DRAG placement (with +40px finger-lift compensation) -> 9/10 -> 8/10
      const vBtnBox = await mPage.getByTestId('wall-control-v').boundingBox();
      const vDragGap = toClient(26 + 5 * 64 + 52 + 6, 26 + 5 * 64 + 26);
      await dispatchTouchDrag(
        cdp,
        mPage,
        vBtnBox!.x + vBtnBox!.width / 2,
        vBtnBox!.y + vBtnBox!.height / 2,
        vDragGap.x,
        vDragGap.y + 40
      );
      await expect(mPage.getByTestId('wall-confirm-bar')).toHaveCount(0);
      await expect(mPage.getByTestId('walls-remaining-1').first()).toHaveText('8/10', { timeout: 5000 });
      await expect(mPage.getByTestId('mobile-turn-status')).toContainText('Player 1');

      // 5. Invalid wall touch drop (off-board) -> zero deduction, turn unchanged
      await dispatchTouchDrag(
        cdp,
        mPage,
        hBtnBox!.x + hBtnBox!.width / 2,
        hBtnBox!.y + hBtnBox!.height / 2,
        12,
        12
      );
      await expect(mPage.getByTestId('walls-remaining-0').first()).toHaveText('8/10');
      await expect(mPage.getByTestId('mobile-turn-status')).toContainText('Player 1');

      // 6. Invalid pawn touch drag (from row 8 col 4 to illegal row 5 col 4) -> rejected
      const p1Start = toClient(26 + 4 * 64 + 26, 26 + 8 * 64 + 26);
      const p1Illegal = toClient(26 + 4 * 64 + 26, 26 + 5 * 64 + 26);
      await dispatchTouchDrag(cdp, mPage, p1Start.x, p1Start.y, p1Illegal.x, p1Illegal.y);
      await expect(mPage.getByTestId('mobile-turn-status')).toContainText('Player 1');

      // 7. Valid pawn touch drag (from row 8 col 4 to legal row 7 col 4) -> advances turn to Player 2
      const p1Legal = toClient(26 + 4 * 64 + 26, 26 + 7 * 64 + 26);
      await dispatchTouchDrag(cdp, mPage, p1Start.x, p1Start.y, p1Legal.x, p1Legal.y);
      await expect(mPage.getByTestId('mobile-turn-status')).toContainText('Player 2', { timeout: 5000 });

      // Confirm genuine touch pointer events were dispatched
      const touchPtrCount = await mPage.evaluate(
        () =>
          (window as unknown as { __touchPtrs: string[] }).__touchPtrs.filter((t) => t === 'touch')
            .length
      );
      expect(touchPtrCount).toBeGreaterThanOrEqual(8);
    } finally {
      await mBrowser.close();
    }

    // Part B: Rotated-board (Player 2 online, 180-degree rotated view) genuine touch pawn drag & wall drag
    const desktopBrowser = await chromium.launch(LAUNCH_OPTS);
    const mobileBrowser = await chromium.launch(LAUNCH_OPTS);
    try {
      const p1Ctx = await desktopBrowser.newContext({ viewport: { width: 1280, height: 800 } });
      const p2Ctx = await mobileBrowser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        deviceScaleFactor: 3,
      });
      const p1Page = await p1Ctx.newPage();
      const p2Page = await p2Ctx.newPage();
      const p2Cdp = await p2Ctx.newCDPSession(p2Page);

      await p1Page.goto(APP_URL);
      await p1Page.getByTestId('create-friend-room-btn').click();
      const codeEl = p1Page.getByTestId('room-code-display');
      await expect(codeEl).toBeVisible({ timeout: 8000 });
      const roomCode = (await codeEl.textContent())?.trim() ?? '';

      await p2Page.goto(APP_URL);
      await p2Page.getByTestId('join-room-code-input').fill(roomCode);
      await p2Page.getByTestId('join-room-submit-btn').tap();
      await expect(p2Page.getByTestId('room-ready-btn')).toBeVisible({ timeout: 8000 });
      await p2Page.getByTestId('room-ready-btn').tap();

      await expect(p1Page.getByLabel('PathClash Game Board')).toBeVisible({ timeout: 10000 });
      await expect(p2Page.getByLabel('PathClash Game Board')).toBeVisible({ timeout: 10000 });

      // P1 makes opening move -> v2
      await p1Page.getByLabel('PathClash Game Board').locator('circle[r="6.5"]').first().click({
        force: true,
      });
      await expect(p2Page.getByTestId('online-sync-badge')).toContainText('v2', { timeout: 8000 });

      const p2Svg = p2Page.getByTestId('game-board').locator('svg');
      const p2Box = await p2Svg.boundingBox();
      expect(p2Box).toBeTruthy();
      const viewSize = 616;
      const toP2Client = (sx: number, sy: number) => ({
        x: p2Box!.x + (sx / viewSize) * p2Box!.width,
        y: p2Box!.y + (sy / viewSize) * p2Box!.height,
      });

      // On rotated board, P2's own pawn is visually at bottom center (displayRow=8, displayCol=4) -> drag up to (7,4)
      const p2PawnStart = toP2Client(26 + 4 * 64 + 26, 26 + 8 * 64 + 26);
      const p2PawnTarget = toP2Client(26 + 4 * 64 + 26, 26 + 7 * 64 + 26);
      await dispatchTouchDrag(p2Cdp, p2Page, p2PawnStart.x, p2PawnStart.y, p2PawnTarget.x, p2PawnTarget.y);
      await expect(p2Page.getByTestId('online-sync-badge')).toContainText('v3', { timeout: 8000 });
      await expect(p1Page.getByTestId('online-sync-badge')).toContainText('v3', { timeout: 8000 });

      // P1 makes second move -> v4
      await p1Page.getByLabel('PathClash Game Board').locator('circle[r="6.5"]').first().click({
        force: true,
      });
      await expect(p2Page.getByTestId('online-sync-badge')).toContainText('v4', { timeout: 8000 });

      // P2 drags a Horizontal wall on the rotated board -> commits immediately to v5 & deducts wall once
      const p2HBtnBox = await p2Page.getByTestId('wall-control-h').boundingBox();
      const p2HGap = toP2Client(26 + 3 * 64 + 26, 26 + 3 * 64 + 52 + 6);
      await dispatchTouchDrag(
        p2Cdp,
        p2Page,
        p2HBtnBox!.x + p2HBtnBox!.width / 2,
        p2HBtnBox!.y + p2HBtnBox!.height / 2,
        p2HGap.x,
        p2HGap.y + 40
      );
      await expect(p2Page.getByTestId('wall-confirm-bar')).toHaveCount(0);
      await expect(p2Page.getByTestId('online-sync-badge')).toContainText('v5', { timeout: 8000 });
      await expect(p1Page.getByTestId('online-sync-badge')).toContainText('v5', { timeout: 8000 });
      await expect(p2Page.getByTestId('walls-remaining-1').first()).toHaveText('9/10', { timeout: 5000 });
    } finally {
      await desktopBrowser.close();
      await mobileBrowser.close();
    }
  });
});
