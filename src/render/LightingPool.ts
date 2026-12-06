import * as THREE from 'three';
import { clamp, damp } from '../core/math';
import type { LevelPalette } from '../core/types';

export interface BrazierLightSource {
  id: string;
  x: number;
  y: number;
  z: number;
  color: number;
  baseIntensity: number;
  distance: number;
}

interface FlashSlot {
  light: THREE.PointLight;
  age: number;
  duration: number;
  peakIntensity: number;
}

/**
 * Zero-recompilation pre-allocated multi-tier light manager:
 * - Tier 1 (Shadow-casting): Moon DirectionalLight + Keep Great Beacon + 2 Nearest-Fight Tower Braziers
 * - Tier 2 (Non-shadow PointLights): 6 Tower Braziers + 2 Torch-Monster Lights + 3 Reused Flash Lights
 * Because all lights are added once during initialization, Three.js never recompiles shaders mid-battle.
 */
export class LightingPool {
  readonly moonLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly beaconLight: THREE.PointLight;

  private readonly shadowTowerLights: THREE.PointLight[] = [];
  private readonly shadowTowerAssignments: (string | null)[] = [];
  private readonly cheapTowerLights: THREE.PointLight[] = [];
  private readonly torchLights: THREE.PointLight[] = [];
  private readonly flashPool: FlashSlot[] = [];

  private beaconBasePos = new THREE.Vector3(0, 3.2, 0);
  private beaconStrength = 1;
  private beaconColorHex = 0xff9438;
  private time = 0;

  constructor(scene: THREE.Scene) {
    this.hemiLight = new THREE.HemisphereLight(0x55759c, 0x161d2b, 0.92);
    scene.add(this.hemiLight);

    this.moonLight = new THREE.DirectionalLight(0x88aad4, 1.25);
    this.moonLight.position.set(-14, 24, -12);
    this.moonLight.castShadow = true;
    this.moonLight.shadow.mapSize.set(1536, 1536);
    this.moonLight.shadow.camera.near = 4;
    this.moonLight.shadow.camera.far = 64;
    const d = 19;
    this.moonLight.shadow.camera.left = -d;
    this.moonLight.shadow.camera.right = d;
    this.moonLight.shadow.camera.top = d;
    this.moonLight.shadow.camera.bottom = -d;
    this.moonLight.shadow.bias = -0.0008;
    this.moonLight.shadow.normalBias = 0.03;
    scene.add(this.moonLight);
    scene.add(this.moonLight.target);

    // Keep Great Beacon shadow light (physical intensity tuned for Three.js r181)
    this.beaconLight = new THREE.PointLight(0xff9438, 72, 28, 1.35);
    this.beaconLight.castShadow = true;
    this.beaconLight.shadow.mapSize.set(512, 512);
    this.beaconLight.shadow.camera.near = 0.4;
    this.beaconLight.shadow.camera.far = 26;
    this.beaconLight.shadow.bias = -0.0018;
    scene.add(this.beaconLight);

    // 2 Shadow-casting Tower Brazier Lights (assigned dynamically to nearest fight towers)
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight(0xff993d, 0, 14.5, 1.4);
      l.castShadow = true;
      l.shadow.mapSize.set(384, 384);
      l.shadow.camera.near = 0.35;
      l.shadow.camera.far = 14;
      l.shadow.bias = -0.002;
      l.position.set(0, -40, 0);
      scene.add(l);
      this.shadowTowerLights.push(l);
      this.shadowTowerAssignments.push(null);
    }

    // 6 Cheaper Non-Shadow Tower Brazier Lights
    for (let i = 0; i < 6; i++) {
      const l = new THREE.PointLight(0xff993d, 0, 12.5, 1.45);
      l.castShadow = false;
      l.position.set(0, -40, 0);
      scene.add(l);
      this.cheapTowerLights.push(l);
    }

    // 2 Torch-Bearing Monster Lights
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight(0xff8e36, 0, 8.0, 1.45);
      l.castShadow = false;
      l.position.set(0, -40, 0);
      scene.add(l);
      this.torchLights.push(l);
    }

    // 3 Reused Explosion / Muzzle / Chain-Lightning Flash Lights
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xffaa44, 0, 16, 1.35);
      l.castShadow = false;
      l.position.set(0, -40, 0);
      scene.add(l);
      this.flashPool.push({
        light: l,
        age: 1,
        duration: 0.25,
        peakIntensity: 0,
      });
    }
  }

  applyPalette(palette: LevelPalette): void {
    this.moonLight.color.setHex(palette.moonColor);
    this.hemiLight.color.setHex(palette.hemiSky);
    this.hemiLight.groundColor.setHex(palette.hemiGround);
    this.beaconColorHex = palette.beaconTint;
    this.beaconLight.color.setHex(palette.beaconTint);
  }

  setBeaconPosition(x: number, y: number, z: number): void {
    this.beaconBasePos.set(x, y, z);
  }

  triggerFlash(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    peakIntensity: number,
    distance: number,
    duration: number
  ): void {
    // Pick oldest / least active flash slot
    let slot = this.flashPool[0];
    let bestProgress = -1;
    for (const s of this.flashPool) {
      const p = s.age / Math.max(0.01, s.duration);
      if (p > bestProgress) {
        bestProgress = p;
        slot = s;
      }
    }
    slot.light.position.set(x, y, z);
    slot.light.color.setHex(colorHex);
    slot.light.distance = distance;
    slot.light.intensity = peakIntensity;
    slot.peakIntensity = peakIntensity;
    slot.duration = duration;
    slot.age = 0;
  }

  update(
    dt: number,
    beaconRatio: number,
    coldFade: number,
    focusPos: THREE.Vector3,
    braziers: BrazierLightSource[],
    torchPositions: { x: number; y: number; z: number }[]
  ): void {
    this.time += dt;

    // 1. Flickering Great Beacon (shrinks and dies smoothly when lives drop)
    const targetStrength = clamp(beaconRatio, 0, 1) * (1 - coldFade);
    this.beaconStrength = damp(this.beaconStrength, targetStrength, 7.5, dt);

    const flicker =
      1 +
      0.13 * Math.sin(this.time * 7.8) +
      0.08 * Math.sin(this.time * 15.1 + 1.4) +
      0.04 * Math.cos(this.time * 23.3);
    const swayX = Math.sin(this.time * 5.2) * 0.14;
    const swayZ = Math.cos(this.time * 6.4) * 0.14;

    this.beaconLight.position.set(
      this.beaconBasePos.x + swayX,
      this.beaconBasePos.y + Math.sin(this.time * 9.5) * 0.08,
      this.beaconBasePos.z + swayZ
    );
    this.beaconLight.color.setHex(this.beaconColorHex);
    this.beaconLight.intensity = (14 + 62 * this.beaconStrength) * this.beaconStrength * flicker;
    this.beaconLight.distance = 12 + 17 * this.beaconStrength;

    // Boost moonlight subtly when beacon goes out so cold moonlight reads dramatically
    this.moonLight.intensity = damp(this.moonLight.intensity, 1.25 + coldFade * 0.55, 4, dt);
    this.hemiLight.intensity = damp(this.hemiLight.intensity, 0.92 + coldFade * 0.25, 4, dt);

    // 2. Assign nearest tower braziers to shadow-casting pool (2) & cheap pool (6)
    const sorted = [...braziers].sort((a, b) => {
      const da = (a.x - focusPos.x) ** 2 + (a.z - focusPos.z) ** 2;
      const db = (b.x - focusPos.x) ** 2 + (b.z - focusPos.z) ** 2;
      return da - db;
    });

    const shadowSources = sorted.slice(0, this.shadowTowerLights.length);
    const cheapSources = sorted.slice(
      this.shadowTowerLights.length,
      this.shadowTowerLights.length + this.cheapTowerLights.length
    );

    const towerFade = 1 - coldFade;
    for (let i = 0; i < this.shadowTowerLights.length; i++) {
      const light = this.shadowTowerLights[i];
      const src = shadowSources[i];
      if (!src) {
        light.intensity = damp(light.intensity, 0, 10, dt);
        this.shadowTowerAssignments[i] = null;
        continue;
      }
      const changed = this.shadowTowerAssignments[i] !== src.id;
      this.shadowTowerAssignments[i] = src.id;
      const fireWave = 0.9 + 0.12 * Math.sin(this.time * 9.3 + i * 2.1 + src.x);
      if (changed) {
        light.position.set(src.x, src.y, src.z);
        light.intensity = 0.05;
      } else {
        light.position.set(
          src.x + Math.sin(this.time * 6.5 + i) * 0.06,
          src.y,
          src.z + Math.cos(this.time * 7.1 + i) * 0.06
        );
      }
      light.color.setHex(src.color);
      light.distance = src.distance;
      light.intensity = damp(light.intensity, src.baseIntensity * fireWave * towerFade, 8, dt);
    }

    for (let i = 0; i < this.cheapTowerLights.length; i++) {
      const light = this.cheapTowerLights[i];
      const src = cheapSources[i];
      if (!src) {
        light.intensity = damp(light.intensity, 0, 10, dt);
        continue;
      }
      const fireWave = 0.9 + 0.12 * Math.sin(this.time * 8.4 + i * 1.7 + src.z);
      light.position.set(src.x, src.y, src.z);
      light.color.setHex(src.color);
      light.distance = src.distance;
      light.intensity = damp(light.intensity, src.baseIntensity * fireWave * towerFade, 10, dt);
    }

    // 3. Torch-carrying Monsters
    for (let i = 0; i < this.torchLights.length; i++) {
      const light = this.torchLights[i];
      const tp = torchPositions[i];
      if (!tp || coldFade > 0.85) {
        light.intensity = damp(light.intensity, 0, 14, dt);
        continue;
      }
      const f = 0.88 + 0.18 * Math.sin(this.time * 13.0 + i * 3.1);
      light.position.set(tp.x, tp.y, tp.z);
      light.intensity = damp(light.intensity, 13.5 * f * (1 - coldFade), 16, dt);
    }

    // 4. Pooled Explosion / Lightning Flashes
    for (const slot of this.flashPool) {
      if (slot.age < slot.duration) {
        slot.age += dt;
        const p = clamp(slot.age / slot.duration, 0, 1);
        // Fast punch, exponential tail
        const env = Math.pow(1 - p, 2.2);
        slot.light.intensity = slot.peakIntensity * env;
      } else {
        slot.light.intensity = 0;
      }
    }
  }
}
