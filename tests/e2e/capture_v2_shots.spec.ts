import { chromium, test } from '@playwright/test';

const APP_URL = 'http://localhost:5179/';
const PREFIX = process.env.SHOT_PREFIX || 'v2_before';
const OUT_DIR = '/Users/suman/PATHCLASH/docs/screenshots';
const LAUNCH_OPTS = { headless: true, args: ['--single-process', '--no-zygote'] };

test('capture-v2-screenshots', async () => {
  const browser = await chromium.launch(LAUNCH_OPTS);
  try {
    const dCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const dPage = await dCtx.newPage();
    await dPage.goto(APP_URL);
    await dPage.waitForTimeout(800);
    await dPage.screenshot({ path: `${OUT_DIR}/${PREFIX}_lobby_desktop.png`, fullPage: false });

    await dPage.getByTestId('nav-rankings').click();
    await dPage.waitForTimeout(500);
    await dPage.screenshot({ path: `${OUT_DIR}/${PREFIX}_rankings.png`, fullPage: false });

    await dPage.getByTestId('nav-puzzles').click();
    await dPage.waitForTimeout(500);
    await dPage.screenshot({ path: `${OUT_DIR}/${PREFIX}_puzzles.png`, fullPage: false });

    await dPage.getByTestId('nav-profile').click();
    await dPage.waitForTimeout(500);
    await dPage.screenshot({ path: `${OUT_DIR}/${PREFIX}_profile.png`, fullPage: false });

    await dPage.getByTestId('nav-play').click();
    await dPage.waitForTimeout(400);
    await dPage.getByTestId('play-computer-btn').click();
    await dPage.waitForTimeout(600);
    await dPage.screenshot({ path: `${OUT_DIR}/${PREFIX}_match_desktop.png`, fullPage: false });
  } finally {
    await browser.close();
  }

  const mobileBrowser = await chromium.launch(LAUNCH_OPTS);
  try {
    const mCtx = await mobileBrowser.newContext({ viewport: { width: 390, height: 844 } });
    const mPage = await mCtx.newPage();
    await mPage.goto(APP_URL);
    await mPage.waitForTimeout(800);
    await mPage.screenshot({ path: `${OUT_DIR}/${PREFIX}_lobby_mobile.png`, fullPage: false });

    await mPage.getByTestId('play-computer-btn').click();
    await mPage.waitForTimeout(600);
    await mPage.screenshot({ path: `${OUT_DIR}/${PREFIX}_match_mobile.png`, fullPage: false });
  } finally {
    await mobileBrowser.close();
  }
});
