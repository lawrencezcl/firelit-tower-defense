import type { TowerType } from '../core/types';
import type { GameApp } from '../sim/GameApp';

const KEY_TO_TOWER: Record<string, TowerType> = {
  '1': 'archer',
  '2': 'bombard',
  '3': 'storm',
  '4': 'guard',
};

/**
 * Unified Desktop Mouse, Mobile Touch, Keyboard (1-4, Space, U, X, Tab, Arrows, M, P),
 * and HTML5 Gamepad API controller.
 */
export class InputController {
  private readonly app: GameApp;
  private readonly canvas: HTMLCanvasElement;
  private prevPadButtons: boolean[] = [];
  private axisCooldown = 0;
  private pollRaf = 0;

  constructor(app: GameApp, canvas: HTMLCanvasElement) {
    this.app = app;
    this.canvas = canvas;
    this.bindPointer();
    this.bindKeyboard();
    this.startGamepadPoll();
  }

  private bindPointer(): void {
    let downX = 0;
    let downY = 0;

    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        this.app.handleHover(e.clientX, e.clientY);
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      downX = e.clientX;
      downY = e.clientY;
      this.app.sound.unlock();
    });

    this.canvas.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) < 22) {
        this.app.handleTapOrClick(e.clientX, e.clientY);
      }
    });
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      this.app.sound.unlock();

      if (e.key in KEY_TO_TOWER) {
        e.preventDefault();
        this.app.triggerHotkeyBuild(KEY_TO_TOWER[e.key]);
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (this.app.sim.phase === 'title' || this.app.sim.phase === 'gameover') {
          this.app.sim.startNewGame();
        } else if (this.app.sim.phase === 'playing') {
          this.app.sim.callNextWaveEarly();
        }
        return;
      }

      if (e.key === 'u' || e.key === 'U') {
        if (this.app.selectedPadId) {
          const t = this.app.sim.getTowerOnPad(this.app.selectedPadId);
          if (t) this.app.sim.upgradeTower(t.id);
        }
      } else if (e.key === 'x' || e.key === 'X' || e.key === 'Backspace') {
        if (this.app.selectedPadId) {
          const t = this.app.sim.getTowerOnPad(this.app.selectedPadId);
          if (t) {
            this.app.sim.sellTower(t.id);
            this.app.selectedPadId = null;
          }
        }
      } else if (e.key === 'Tab') {
        e.preventDefault();
        this.app.selectPadOrCycle(e.shiftKey ? -1 : 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        this.app.selectPadDirectionally(-1, 0);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        this.app.selectPadDirectionally(1, 0);
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        this.app.selectPadDirectionally(0, -1);
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        this.app.selectPadDirectionally(0, 1);
      } else if (e.key === 'm' || e.key === 'M') {
        this.app.sound.toggleMute();
      } else if (e.key === 'p' || e.key === 'P') {
        if (this.app.sim.phase === 'playing') this.app.sim.phase = 'paused';
        else if (this.app.sim.phase === 'paused') this.app.sim.phase = 'playing';
      } else if (e.key === 'Escape') {
        this.app.selectedPadId = null;
        this.app.quickPlaceType = null;
        this.app.rallyModeTowerId = null;
      }
    });
  }

  private startGamepadPoll(): void {
    let lastT = performance.now();
    const poll = (now: number) => {
      const dt = (now - lastT) / 1000;
      lastT = now;
      this.pollGamepad(dt);
      this.pollRaf = requestAnimationFrame(poll);
    };
    this.pollRaf = requestAnimationFrame(poll);
  }

  private pollGamepad(dt: number): void {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    const gp = pads[0];
    if (!gp) return;

    this.axisCooldown = Math.max(0, this.axisCooldown - dt);
    const pressed = gp.buttons.map((b) => b.pressed);
    const edge = (idx: number) => Boolean(pressed[idx] && !this.prevPadButtons[idx]);

    // Left stick / D-pad pad navigation
    const axX = (gp.axes[0] ?? 0) + (pressed[15] ? 1 : 0) - (pressed[14] ? 1 : 0);
    const axY = (gp.axes[1] ?? 0) + (pressed[13] ? 1 : 0) - (pressed[12] ? 1 : 0);
    if (this.axisCooldown <= 0 && (Math.abs(axX) > 0.55 || Math.abs(axY) > 0.55)) {
      this.app.selectPadDirectionally(axX, axY);
      this.axisCooldown = 0.22;
    }

    if (edge(0)) {
      // A button: start / retry OR build Archer / upgrade selected
      this.app.sound.unlock();
      if (this.app.sim.phase === 'title' || this.app.sim.phase === 'gameover') {
        this.app.sim.startNewGame();
      } else if (!this.app.selectedPadId) {
        this.app.selectPadOrCycle(1);
      } else {
        const existing = this.app.sim.getTowerOnPad(this.app.selectedPadId);
        if (existing) this.app.sim.upgradeTower(existing.id);
        else this.app.sim.buildTower(this.app.selectedPadId, 'archer');
      }
    }
    if (edge(2) && this.app.selectedPadId) {
      // X button: Bombard
      this.app.sim.buildTower(this.app.selectedPadId, 'bombard');
    }
    if (edge(3) && this.app.selectedPadId) {
      // Y button: Storm Spire
      this.app.sim.buildTower(this.app.selectedPadId, 'storm');
    }
    if (edge(1)) {
      // B button: Guard Post if empty pad, or cancel selection
      if (this.app.selectedPadId && !this.app.sim.getTowerOnPad(this.app.selectedPadId)) {
        this.app.sim.buildTower(this.app.selectedPadId, 'guard');
      } else {
        this.app.selectedPadId = null;
      }
    }
    if (edge(4) || edge(9)) {
      // LB / Start: Call Next Wave Early
      if (this.app.sim.phase === 'playing') {
        this.app.sim.callNextWaveEarly();
      }
    }
    if (edge(5)) {
      // RB: cycle pads
      this.app.selectPadOrCycle(1);
    }

    this.prevPadButtons = pressed;
  }

  dispose(): void {
    cancelAnimationFrame(this.pollRaf);
  }
}
