import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(FRONTEND_DIR, 'public', 'og-image.png');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1200px;
    height: 630px;
    overflow: hidden;
    background: #090D16;
    font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
    color: #F8FAFC;
    position: relative;
  }
  .canvas {
    width: 1200px;
    height: 630px;
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 58px 66px;
    background:
      radial-gradient(circle at 14% 18%, rgba(139, 92, 246, 0.28), transparent 46%),
      radial-gradient(circle at 86% 84%, rgba(34, 211, 238, 0.22), transparent 46%),
      linear-gradient(135deg, #090D16 0%, #0E1526 52%, #0B1120 100%);
  }
  .grid-overlay {
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(rgba(148, 163, 184, 0.06) 1px, transparent 1px),
      linear-gradient(90deg, rgba(148, 163, 184, 0.06) 1px, transparent 1px);
    background-size: 40px 40px;
    pointer-events: none;
  }
  .frame {
    position: absolute;
    inset: 22px;
    border-radius: 24px;
    border: 1px solid rgba(148, 163, 184, 0.16);
    pointer-events: none;
  }
  .left {
    position: relative;
    z-index: 2;
    width: 590px;
    display: flex;
    flex-direction: column;
    gap: 22px;
  }
  .brand-row {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .logo-box {
    width: 56px;
    height: 56px;
    border-radius: 16px;
    background: linear-gradient(135deg, #8B5CF6, #6D28D9);
    border: 1px solid rgba(255, 255, 255, 0.2);
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 12px 32px rgba(139, 92, 246, 0.35);
  }
  .brand-name {
    font-size: 32px;
    font-weight: 900;
    letter-spacing: -0.03em;
    color: #F8FAFC;
  }
  .brand-tag {
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: #A78BFA;
    margin-top: 2px;
  }
  h1 {
    font-size: 56px;
    line-height: 1.06;
    font-weight: 900;
    letter-spacing: -0.035em;
    color: #F8FAFC;
  }
  .grad {
    background: linear-gradient(90deg, #A78BFA 0%, #22D3EE 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
  }
  .subtitle {
    font-size: 20px;
    line-height: 1.48;
    color: #94A3B8;
    max-width: 540px;
    font-weight: 500;
  }
  .pills {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 4px;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 14px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.85);
    border: 1px solid rgba(148, 163, 184, 0.2);
    font-size: 14px;
    font-weight: 700;
    color: #E2E8F0;
  }
  .dot { width: 8px; height: 8px; border-radius: 999px; }
  .url-badge {
    margin-top: 6px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 15px;
    font-weight: 600;
    color: #67E8F9;
    letter-spacing: 0.02em;
  }
  .right {
    position: relative;
    z-index: 2;
    width: 470px;
    height: 470px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="grid-overlay"></div>
    <div class="frame"></div>
    <div class="left">
      <div class="brand-row">
        <div class="logo-box">
          <svg width="34" height="34" viewBox="0 0 36 36" fill="none">
            <rect x="4" y="4" width="11" height="11" rx="3" fill="rgba(255,255,255,0.22)"/>
            <rect x="21" y="4" width="11" height="11" rx="3" fill="rgba(255,255,255,0.14)"/>
            <rect x="4" y="21" width="11" height="11" rx="3" fill="rgba(255,255,255,0.14)"/>
            <rect x="21" y="21" width="11" height="11" rx="3" fill="rgba(34,211,238,0.4)"/>
            <rect x="15.5" y="4" width="5" height="28" rx="2.5" fill="#FBBF24"/>
            <circle cx="9.5" cy="26.5" r="4.2" fill="#FFFFFF"/>
            <circle cx="26.5" cy="9.5" r="4.2" fill="#22D3EE"/>
          </svg>
        </div>
        <div>
          <div class="brand-name">PathClash</div>
          <div class="brand-tag">Every move matters.</div>
        </div>
      </div>

      <h1>
        Free Online<br/>
        <span class="grad">Barricade Strategy</span>
      </h1>

      <p class="subtitle">
        Race across a 9×9 tactical board, place precision walls, challenge friends online, or master PathBot AI offline.
      </p>

      <div class="pills">
        <span class="pill"><span class="dot" style="background:#8B5CF6"></span>1v1 Ranked</span>
        <span class="pill"><span class="dot" style="background:#22D3EE"></span>4-Player Arena</span>
        <span class="pill"><span class="dot" style="background:#34D399"></span>PathBot AI</span>
        <span class="pill"><span class="dot" style="background:#FBBF24"></span>Tactical Puzzles</span>
      </div>

      <div class="url-badge">pathclashgame.vercel.app</div>
    </div>

    <div class="right">
      <svg width="470" height="470" viewBox="0 0 460 460" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="boardBase" x1="60" y1="60" x2="400" y2="400" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#1A2540"/>
            <stop offset="100%" stop-color="#0D1426"/>
          </linearGradient>
          <linearGradient id="wallAmber" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#FDE68A"/>
            <stop offset="50%" stop-color="#F59E0B"/>
            <stop offset="100%" stop-color="#D97706"/>
          </linearGradient>
          <radialGradient id="violetPawn" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stop-color="#DDD6FE"/>
            <stop offset="45%" stop-color="#8B5CF6"/>
            <stop offset="100%" stop-color="#4C1D95"/>
          </radialGradient>
          <radialGradient id="cyanPawn" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stop-color="#CFFAFE"/>
            <stop offset="45%" stop-color="#22D3EE"/>
            <stop offset="100%" stop-color="#0E7490"/>
          </radialGradient>
          <filter id="glowV" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="10" result="b"/>
            <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
          <filter id="glowC" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="10" result="b"/>
            <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
        </defs>

        <!-- Isometric diamond board plate -->
        <g transform="translate(230 235)">
          <polygon points="0,-175 198,-60 0,175 -198,-60" fill="#060A13" opacity="0.7" transform="translate(0, 18)"/>
          <polygon points="0,-175 198,-60 0,175 -198,-60" fill="url(#boardBase)" stroke="#334155" stroke-width="2.5"/>

          <!-- 7x7 stylized isometric tiles -->
          ${Array.from({ length: 7 }, (_, r) =>
            Array.from({ length: 7 }, (_, c) => {
              const stepX = 25;
              const stepY = 20;
              const cx = (c - r) * stepX;
              const cy = (c + r - 6) * stepY - 12;
              const isGoalTop = r === 0;
              const isGoalBot = r === 6;
              const fill = isGoalTop
                ? 'rgba(34,211,238,0.16)'
                : isGoalBot
                ? 'rgba(139,92,246,0.18)'
                : (r + c) % 2 === 0
                ? 'rgba(30,41,59,0.9)'
                : 'rgba(15,23,42,0.95)';
              return `<polygon points="${cx},${cy - 16} ${cx + 21},${cy} ${cx},${cy + 16} ${cx - 21},${cy}" fill="${fill}" stroke="rgba(148,163,184,0.22)" stroke-width="1"/>`;
            }).join('')
          ).join('')}

          <!-- Dotted shortest path highlight -->
          <polyline points="0,108 25,88 50,68 25,48 0,28 -25,8 0,-12 25,-32 0,-52" fill="none" stroke="#A78BFA" stroke-width="3.5" stroke-dasharray="6 6" stroke-linecap="round" opacity="0.9"/>

          <!-- Glowing Barricade Walls -->
          <line x1="-68" y1="22" x2="-12" y2="-22" stroke="url(#wallAmber)" stroke-width="11" stroke-linecap="round"/>
          <line x1="8" y1="-2" x2="64" y2="42" stroke="url(#wallAmber)" stroke-width="11" stroke-linecap="round"/>
          <line x1="-42" y1="-62" x2="14" y2="-106" stroke="url(#wallAmber)" stroke-width="11" stroke-linecap="round"/>
          <line x1="36" y1="-78" x2="90" y2="-36" stroke="url(#wallAmber)" stroke-width="11" stroke-linecap="round"/>

          <!-- Violet Pawn (South Player) -->
          <g transform="translate(0, 82)" filter="url(#glowV)">
            <ellipse cx="0" cy="14" rx="18" ry="10" fill="rgba(139,92,246,0.4)"/>
            <circle cx="0" cy="-6" r="17" fill="url(#violetPawn)" stroke="#EDE9FE" stroke-width="2"/>
          </g>

          <!-- Cyan Pawn (North Player) -->
          <g transform="translate(24, -58)" filter="url(#glowC)">
            <ellipse cx="0" cy="14" rx="18" ry="10" fill="rgba(34,211,238,0.4)"/>
            <circle cx="0" cy="-6" r="17" fill="url(#cyanPawn)" stroke="#ECFEFF" stroke-width="2"/>
          </g>
        </g>
      </svg>
    </div>
  </div>
</body>
</html>`;

const browser = await chromium.launch({
  headless: true,
  args: ['--single-process', '--no-zygote', '--no-sandbox'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  await page.screenshot({ path: OUTPUT_PATH, type: 'png' });
  const stat = fs.statSync(OUTPUT_PATH);
  console.log(`Generated ${OUTPUT_PATH} (${stat.size} bytes)`);
} finally {
  await browser.close();
}
