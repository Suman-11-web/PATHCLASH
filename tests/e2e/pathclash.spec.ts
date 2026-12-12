import { chromium, expect, test } from '@playwright/test';

const APP_URL = 'http://localhost:5179/';
const API_BASE = 'http://localhost:8000/api';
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

      // 8. Resignation -> finished match result banner
      await pageB.getByTestId('online-resign-btn').click();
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

      for (const tabName of ['Puzzles', 'Rankings', 'Profile']) {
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
});
