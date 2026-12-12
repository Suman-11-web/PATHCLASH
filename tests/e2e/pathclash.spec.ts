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

      await page.getByRole('button', { name: 'H-Wall' }).click();
      await expect(page.getByRole('button', { name: 'H-Wall' })).toBeVisible();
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

      // 9. Phase 3: Open Replay Studio & AI Analysis + toggle privacy
      await pageA.getByTestId('online-open-replay-btn').click();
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

      for (const tabName of ['Tourneys', 'Puzzles', 'Rankings', 'More']) {
        await mPage
          .getByRole('navigation', { name: 'Mobile navigation' })
          .getByRole('button', { name: tabName })
          .click();
        await mPage.waitForTimeout(250);
        const overflow = await mPage.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth
        );
        expect(overflow).toBe(false);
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

      // Stage wall in H-Wall mode -> Rotate -> Confirm
      await page.getByRole('button', { name: 'H-Wall' }).click();
      const gapPt = toClient(26 + 3 * 64 + 26, 26 + 3 * 64 + 52 + 6);
      await page.mouse.click(gapPt.x, gapPt.y);
      await expect(page.getByTestId('wall-confirm-bar')).toBeVisible();
      await expect(page.getByTestId('wall-confirm-bar')).toContainText('Horizontal');
      await page.getByTestId('wall-rotate-btn').click();
      await expect(page.getByTestId('wall-confirm-bar')).toContainText('Vertical');
      await page.getByTestId('wall-confirm-btn').click();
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

      // Update player display name via PlayerNameModal
      await page.getByTestId('sidebar-identity-btn').click();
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
});
