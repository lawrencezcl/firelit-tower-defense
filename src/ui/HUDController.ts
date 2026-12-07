import { SELL_REFUND_RATE, TOWER_DEFS } from '../core/constants';
import type { HudSnapshot, TowerType } from '../core/types';
import type { GameApp } from '../sim/GameApp';

const TOWER_ORDER: TowerType[] = ['archer', 'bombard', 'storm', 'guard'];

const TOWER_ICONS: Record<TowerType, string> = {
  archer: '🏹',
  bombard: '💣',
  storm: '⚡',
  guard: '🛡️',
};

export class HUDController {
  private readonly app: GameApp;
  private readonly root: HTMLElement;

  // Persistent DOM elements for zero flicker at 60fps
  private readonly livesEl: HTMLElement;
  private readonly flameBarEl: HTMLElement;
  private readonly goldEl: HTMLElement;
  private readonly waveEl: HTMLElement;
  private readonly levelEl: HTMLElement;
  private readonly killsEl: HTMLElement;
  private readonly countdownBtn: HTMLButtonElement;
  private readonly speedBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly bossBarWrap: HTMLElement;
  private readonly bossBarFill: HTMLElement;
  private readonly bannerEl: HTMLElement;
  private readonly bannerTitle: HTMLElement;
  private readonly bannerSub: HTMLElement;
  private readonly popoverEl: HTMLElement;
  private readonly quickBarEl: HTMLElement;
  private readonly titleOverlay: HTMLElement;
  private readonly gameoverOverlay: HTMLElement;
  private readonly gameoverStats: HTMLElement;

  private lastPopoverKey = '';
  private lastGold = -1;

  constructor(app: GameApp, container: HTMLElement) {
    this.app = app;
    this.root = container;
    this.root.innerHTML = `
      <div class="hud-top">
        <div class="hud-stat-group">
          <div class="hud-badge beacon-badge" title="Beacon Lives">
            <span class="hud-icon">🔥</span>
            <div class="hud-col">
              <div class="hud-row">
                <span class="hud-label">BEACON</span>
                <span class="hud-value" id="hud-lives">15</span>
              </div>
              <div class="flame-track"><div class="flame-fill" id="hud-flame-fill"></div></div>
            </div>
          </div>

          <div class="hud-badge gold-badge" title="Gold">
            <span class="hud-icon">🪙</span>
            <div class="hud-col">
              <span class="hud-label">GOLD</span>
              <span class="hud-value" id="hud-gold">240</span>
            </div>
          </div>

          <div class="hud-badge" title="Monsters Slain">
            <span class="hud-icon">💀</span>
            <div class="hud-col">
              <span class="hud-label">SLAIN</span>
              <span class="hud-value" id="hud-kills">0</span>
            </div>
          </div>
        </div>

        <div class="hud-center-group">
          <div class="hud-badge wave-badge">
            <div class="hud-col center">
              <span class="hud-label" id="hud-level">Moonlit Mountain Pass</span>
              <span class="hud-value" id="hud-wave">Wave 0</span>
            </div>
          </div>
          <button class="hud-btn wave-call-btn" id="btn-call-wave" type="button">
            Call Wave [Space]
          </button>
        </div>

        <div class="hud-actions">
          <button class="hud-btn icon-btn" id="btn-speed" type="button" title="Toggle Speed (1x/2x)">1×</button>
          <button class="hud-btn icon-btn" id="btn-mute" type="button" title="Mute Audio [M]">🔊</button>
        </div>
      </div>

      <div class="boss-bar-wrap hidden" id="boss-bar-wrap">
        <span class="boss-title">Dread Bone Giant</span>
        <div class="boss-track"><div class="boss-fill" id="boss-fill"></div></div>
      </div>

      <div class="chapter-banner hidden" id="chapter-banner">
        <div class="banner-title" id="banner-title"></div>
        <div class="banner-sub" id="banner-sub"></div>
      </div>

      <div class="pad-popover hidden" id="pad-popover"></div>

      <div class="quick-bar" id="quick-bar">
        ${TOWER_ORDER.map(
          (t) => `
          <button class="quick-btn" data-quick-tower="${t}" type="button">
            <span class="q-key">${TOWER_DEFS[t].hotkey}</span>
            <span class="q-ico">${TOWER_ICONS[t]}</span>
            <span class="q-name">${TOWER_DEFS[t].name.split(' ')[0]}</span>
            <span class="q-cost">${TOWER_DEFS[t].tiers[0].cost}g</span>
          </button>`
        ).join('')}
      </div>

      <div class="modal-overlay" id="title-overlay">
        <div class="story-card">
          <div class="story-crest">🔥</div>
          <h1 class="story-title">FIRELIT</h1>
          <p class="story-subtitle">Defend the Keep’s Great Beacon</p>
          <p class="story-desc">
            Command four firelit tower orders across moonlit mountain passes. Intercept swarms, shatter armoured knights with storm crystals, block roads with shield footmen, and hold back the Dread Giants.
          </p>
          <div class="story-controls-hint">
            Tap pads or press <b>1–4</b> to build • <b>Space</b> calls waves early • Mouse, Touch &amp; Gamepad supported
          </div>
          <div class="chapter-selector" id="chapter-selector" role="radiogroup" aria-label="Chapter">
            <button class="chapter-btn selected" data-chapter="0" type="button" role="radio" aria-checked="true">I. Mountain Pass</button>
            <button class="chapter-btn" data-chapter="1" type="button" role="radio" aria-checked="false">II. Sunken Bog</button>
            <button class="chapter-btn" data-chapter="2" type="button" role="radio" aria-checked="false">III. Ashen Caldera</button>
            <button class="chapter-btn" data-chapter="3" type="button" role="radio" aria-checked="false">IV. Frostbite</button>
          </div>
          <button class="primary-cta" id="btn-start-game" type="button">Light the Beacon</button>
        </div>
      </div>

      <div class="modal-overlay hidden" id="gameover-overlay">
        <div class="story-card">
          <div class="story-crest cold">🌙</div>
          <h2 class="story-title">The Beacon Went Out</h2>
          <p class="story-subtitle">Cold moonlight reclaims the mountain pass</p>
          <p class="story-desc" id="gameover-stats"></p>
          <button class="primary-cta" id="btn-retry-game" type="button">Relight the Beacon</button>
        </div>
      </div>
    `;

    this.livesEl = this.q('#hud-lives');
    this.flameBarEl = this.q('#hud-flame-fill');
    this.goldEl = this.q('#hud-gold');
    this.waveEl = this.q('#hud-wave');
    this.levelEl = this.q('#hud-level');
    this.killsEl = this.q('#hud-kills');
    this.countdownBtn = this.q('#btn-call-wave') as HTMLButtonElement;
    this.speedBtn = this.q('#btn-speed') as HTMLButtonElement;
    this.muteBtn = this.q('#btn-mute') as HTMLButtonElement;
    this.bossBarWrap = this.q('#boss-bar-wrap');
    this.bossBarFill = this.q('#boss-fill');
    this.bannerEl = this.q('#chapter-banner');
    this.bannerTitle = this.q('#banner-title');
    this.bannerSub = this.q('#banner-sub');
    this.popoverEl = this.q('#pad-popover');
    this.quickBarEl = this.q('#quick-bar');
    this.titleOverlay = this.q('#title-overlay');
    this.gameoverOverlay = this.q('#gameover-overlay');
    this.gameoverStats = this.q('#gameover-stats');

    this.bindEvents();
  }

  private q(sel: string): HTMLElement {
    const el = this.root.querySelector(sel);
    if (!el) throw new Error(`Missing HUD node: ${sel}`);
    return el as HTMLElement;
  }

  private bindEvents(): void {
    let selectedChapter = 0;
    const chapterBtns = Array.from(this.root.querySelectorAll<HTMLElement>('.chapter-btn'));
    chapterBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedChapter = Number(btn.getAttribute('data-chapter')) || 0;
        chapterBtns.forEach((b) => {
          const on = b === btn;
          b.classList.toggle('selected', on);
          b.setAttribute('aria-checked', on ? 'true' : 'false');
        });
      });
    });
    this.q('#btn-start-game').addEventListener('click', (e) => {
      e.stopPropagation();
      this.app.sound.unlock();
      this.app.sim.startNewGame(selectedChapter);
    });
    this.q('#btn-retry-game').addEventListener('click', () => {
      this.app.sound.unlock();
      this.app.sim.startNewGame();
    });
    this.countdownBtn.addEventListener('click', () => {
      this.app.sound.unlock();
      this.app.sim.callNextWaveEarly();
    });
    this.speedBtn.addEventListener('click', () => {
      this.app.sound.unlock();
      this.app.speedMultiplier = this.app.speedMultiplier === 1 ? 2 : 1;
    });
    this.muteBtn.addEventListener('click', () => {
      this.app.sound.unlock();
      this.app.sound.toggleMute();
    });

    this.quickBarEl.querySelectorAll('[data-quick-tower]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.getAttribute('data-quick-tower') as TowerType;
        this.app.triggerHotkeyBuild(type);
      });
    });

    this.popoverEl.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = (e.target as HTMLElement).closest('[data-action]') as HTMLElement | null;
      if (!target) return;
      const action = target.getAttribute('data-action');
      this.app.sound.unlock();

      if (action === 'build') {
        const padId = target.getAttribute('data-pad')!;
        const type = target.getAttribute('data-tower') as TowerType;
        this.app.sim.buildTower(padId, type);
        this.lastPopoverKey = '';
      } else if (action === 'upgrade') {
        const tid = target.getAttribute('data-tower-id')!;
        this.app.sim.upgradeTower(tid);
        this.lastPopoverKey = '';
      } else if (action === 'sell') {
        const tid = target.getAttribute('data-tower-id')!;
        this.app.sim.sellTower(tid);
        this.app.selectedPadId = null;
        this.lastPopoverKey = '';
      } else if (action === 'rally') {
        const tid = target.getAttribute('data-tower-id')!;
        this.app.rallyModeTowerId = this.app.rallyModeTowerId === tid ? null : tid;
        this.lastPopoverKey = '';
      } else if (action === 'close') {
        this.app.selectedPadId = null;
        this.app.rallyModeTowerId = null;
      }
    });
  }

  update(snap: HudSnapshot): void {
    this.livesEl.textContent = `${snap.lives}`;
    const lifePct = Math.round((snap.lives / Math.max(1, snap.maxLives)) * 100);
    this.flameBarEl.style.width = `${lifePct}%`;

    if (snap.gold !== this.lastGold) {
      if (this.lastGold >= 0 && snap.gold > this.lastGold) {
        this.goldEl.classList.remove('pulse');
        void this.goldEl.offsetWidth;
        this.goldEl.classList.add('pulse');
      }
      this.lastGold = snap.gold;
      this.goldEl.textContent = `${snap.gold}`;
    }

    this.killsEl.textContent = `${snap.kills}`;
    this.levelEl.textContent = snap.levelName;
    this.waveEl.textContent = snap.wave === 0 ? 'Prepare Defense' : `Wave ${snap.wave}`;
    this.speedBtn.textContent = `${snap.speedMultiplier}×`;
    this.speedBtn.classList.toggle('active', snap.speedMultiplier === 2);
    this.muteBtn.textContent = snap.muted ? '🔇' : '🔊';

    if (snap.phase === 'playing') {
      if (snap.earlyBonusPreview > 0) {
        this.countdownBtn.disabled = false;
        const sec = Math.max(1, Math.ceil(snap.nextWaveCountdown));
        this.countdownBtn.textContent = snap.waveActive
          ? `Next Wave +${snap.earlyBonusPreview}g`
          : `Wave ${snap.wave + 1} in ${sec}s • Call (+${snap.earlyBonusPreview}g)`;
      } else {
        this.countdownBtn.disabled = true;
        this.countdownBtn.textContent = `Wave ${snap.wave} Active`;
      }
    } else {
      this.countdownBtn.disabled = true;
      this.countdownBtn.textContent = snap.phase === 'title' ? 'Awaiting Command' : 'Transitioning...';
    }

    // Boss HP bar
    this.bossBarWrap.classList.toggle('hidden', !snap.bossActive);
    if (snap.bossActive) {
      this.bossBarFill.style.width = `${Math.round(snap.bossHpRatio * 100)}%`;
    }

    // Chapter / Wave Banner
    this.bannerEl.classList.toggle('hidden', !snap.bannerText);
    if (snap.bannerText) {
      this.bannerTitle.textContent = snap.bannerText;
      this.bannerSub.textContent = snap.bannerSubtext ?? '';
    }

    // Quick Place Bar
    this.quickBarEl.classList.toggle('hidden', snap.phase !== 'playing');
    this.quickBarEl.querySelectorAll('[data-quick-tower]').forEach((el) => {
      const type = el.getAttribute('data-quick-tower') as TowerType;
      const cost = TOWER_DEFS[type].tiers[0].cost;
      el.classList.toggle('selected', snap.quickPlaceType === type);
      el.classList.toggle('unaffordable', snap.gold < cost);
    });

    // Title & Dramatic Game Over Overlays (wait 1.4s for beacon cold moonlight beat!)
    this.titleOverlay.classList.toggle('hidden', snap.phase !== 'title');
    const showGameOver = snap.phase === 'gameover' && this.app.sim.gameOverBeatTimer >= 1.35;
    this.gameoverOverlay.classList.toggle('hidden', !showGameOver);
    if (showGameOver) {
      this.gameoverStats.textContent = `Held until Wave ${snap.wave} in ${snap.levelName} • ${snap.kills} Monsters Slain • Score ${snap.score}`;
    }

    // Context Popover Menu (Build 4 Towers OR Upgrade / Sell / Rally)
    this.renderPopover(snap);
  }

  private renderPopover(snap: HudSnapshot): void {
    const sel = snap.selected;
    if (!sel || snap.phase !== 'playing' || snap.rallyModeTowerId) {
      this.popoverEl.classList.add('hidden');
      this.lastPopoverKey = '';
      return;
    }

    this.popoverEl.classList.remove('hidden');

    // Clamp cleanly inside viewport so mobile phones never clip!
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popW = Math.min(286, vw - 24);
    const popH = sel.kind === 'pad' ? 235 : 196;
    const px = Math.max(12 + popW * 0.5, Math.min(vw - 12 - popW * 0.5, sel.screenX));
    let py = sel.screenY - 26;
    if (py - popH < 72) {
      py = Math.min(vh - 96, sel.screenY + popH + 22);
    }
    this.popoverEl.style.left = `${px}px`;
    this.popoverEl.style.top = `${py}px`;

    const key =
      sel.kind === 'pad'
        ? `pad:${sel.padId}:${snap.gold}`
        : `twr:${sel.tower!.id}:${sel.tower!.tier}:${snap.gold}`;

    if (key === this.lastPopoverKey) return;
    this.lastPopoverKey = key;

    if (sel.kind === 'pad') {
      this.popoverEl.innerHTML = `
        <div class="pop-header">
          <span>Build Tower</span>
          <button class="pop-close" data-action="close" type="button">✕</button>
        </div>
        <div class="pop-grid">
          ${TOWER_ORDER.map((type) => {
            const def = TOWER_DEFS[type];
            const cost = def.tiers[0].cost;
            const canAfford = snap.gold >= cost;
            return `
              <button class="pop-tower-btn ${canAfford ? '' : 'disabled'}"
                data-action="build" data-pad="${sel.padId}" data-tower="${type}"
                ${canAfford ? '' : 'disabled'} type="button">
                <div class="pt-top"><span>${TOWER_ICONS[type]} ${def.name}</span><span class="pt-cost">${cost}g</span></div>
                <div class="pt-role">${def.role}</div>
              </button>`;
          }).join('')}
        </div>
      `;
    } else if (sel.tower) {
      const t = sel.tower;
      const def = TOWER_DEFS[t.type];
      const curStats = def.tiers[t.tier - 1];
      const nextStats = t.tier < 3 ? def.tiers[t.tier as 1 | 2] : null;
      const canUp = nextStats ? snap.gold >= nextStats.cost : false;
      const refund = Math.round(t.totalInvested * SELL_REFUND_RATE);

      this.popoverEl.innerHTML = `
        <div class="pop-header">
          <span>${TOWER_ICONS[t.type]} ${curStats.label} (Tier ${t.tier}/3)</span>
          <button class="pop-close" data-action="close" type="button">✕</button>
        </div>
        <div class="pop-stats">
          <span>DMG ${curStats.damage}</span>
          <span>RNG ${curStats.range.toFixed(1)}</span>
          <span>KILLS ${t.kills}</span>
        </div>
        <div class="pop-actions">
          ${
            nextStats
              ? `<button class="pop-act-btn upgrade ${canUp ? '' : 'disabled'}" data-action="upgrade" data-tower-id="${t.id}" ${canUp ? '' : 'disabled'} type="button">
                   Upgrade [U] • ${nextStats.cost}g
                 </button>`
              : `<div class="pop-maxed">Max Tier Reached</div>`
          }
          ${
            t.type === 'guard'
              ? `<button class="pop-act-btn rally" data-action="rally" data-tower-id="${t.id}" type="button">Move Rally Point</button>`
              : ''
          }
          <button class="pop-act-btn sell" data-action="sell" data-tower-id="${t.id}" type="button">
            Sell [X] (+${refund}g)
          </button>
        </div>
      `;
    }
  }
}
