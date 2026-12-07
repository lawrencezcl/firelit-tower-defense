import * as THREE from 'three';
import { addInkOutline, createCelMaterial } from '../render/celMaterial';
import { createGlowSpriteTexture } from '../render/textures';
import type { EnemyState, FootmanState } from '../core/types';

let glowSpriteTex: THREE.CanvasTexture | null = null;
function getGlow(): THREE.CanvasTexture {
  if (!glowSpriteTex) glowSpriteTex = createGlowSpriteTexture();
  return glowSpriteTex;
}

/**
 * Shared thin cartoon health bar floating cleanly above wounded units & bosses.
 */
class HealthBarVisual {
  readonly group = new THREE.Group();
  private readonly fillMesh: THREE.Mesh;
  private readonly fillMat: THREE.MeshBasicMaterial;
  private readonly width: number;

  constructor(width: number, height: number, fillColor: number) {
    this.width = width;
    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(width + 0.06, height + 0.05),
      new THREE.MeshBasicMaterial({ color: 0x0b0e14, side: THREE.DoubleSide })
    );
    this.fillMat = new THREE.MeshBasicMaterial({ color: fillColor, side: THREE.DoubleSide });
    this.fillMesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), this.fillMat);
    this.fillMesh.position.z = 0.005;
    this.group.add(bg, this.fillMesh);
  }

  update(ratio: number, cameraQuat: THREE.Quaternion, alwaysShow = false): void {
    const r = THREE.MathUtils.clamp(ratio, 0, 1);
    this.group.visible = alwaysShow ? r > 0 : r > 0 && r < 0.995;
    if (!this.group.visible) return;
    this.group.quaternion.copy(cameraQuat);
    this.fillMesh.scale.x = Math.max(0.01, r);
    this.fillMesh.position.x = -this.width * 0.5 * (1 - r);
  }
}

/**
 * Guard Post Footman: armored helmet/cape, swinging legs, round shield + torch in left hand,
 * steel sword in right hand with clear duel swing arc & hit flinch.
 */
export class FootmanVisual {
  readonly root = new THREE.Group();
  private readonly bodyPivot = new THREE.Group();
  private readonly legL: THREE.Mesh;
  private readonly legR: THREE.Mesh;
  private readonly swordArm = new THREE.Group();
  private readonly shieldArm = new THREE.Group();
  private readonly healthBar: HealthBarVisual;
  private readonly flashMats: THREE.MeshToonMaterial[] = [];

  constructor(tier: 1 | 2 | 3) {
    const tunicColor = tier === 1 ? 0x4b5c73 : tier === 2 ? 0x3b5882 : 0x7c342e;
    const armorColor = tier === 1 ? 0x7d8a9c : tier === 2 ? 0xa3b3c9 : 0xd1b36b;
    const tunicMat = createCelMaterial({ color: tunicColor, shadowTint: 0x101828 });
    const armorMat = createCelMaterial({ color: armorColor, shadowTint: 0x162033 });
    const skinMat = createCelMaterial({ color: 0xdab08c, shadowTint: 0x2c1d21 });
    this.flashMats.push(tunicMat, armorMat);

    const legGeo = new THREE.BoxGeometry(0.11, 0.28, 0.12);
    this.legL = new THREE.Mesh(legGeo, armorMat);
    this.legL.position.set(-0.08, 0.14, 0);
    this.legR = new THREE.Mesh(legGeo, armorMat);
    this.legR.position.set(0.08, 0.14, 0);
    this.bodyPivot.add(this.legL, this.legR);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.36, 6), tunicMat);
    torso.position.y = 0.44;
    torso.castShadow = true;
    addInkOutline(torso, 0.016);
    this.bodyPivot.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 7, 6), skinMat);
    head.position.y = 0.72;
    this.bodyPivot.add(head);

    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.16, 7), armorMat);
    helm.position.y = 0.78;
    addInkOutline(helm, 0.015);
    this.bodyPivot.add(helm);

    if (tier >= 2) {
      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.22), createCelMaterial({ color: 0x9c3228 }));
      crest.position.y = 0.91;
      this.bodyPivot.add(crest);
    }

    // Sword arm (Right)
    this.swordArm.position.set(-0.2, 0.54, 0.06);
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 0.46, 0.09),
      createCelMaterial({ color: 0xd0dce8, shadowTint: 0x1a263a })
    );
    blade.position.set(0, 0.22, 0.16);
    blade.rotation.x = 0.85;
    addInkOutline(blade, 0.012);
    this.swordArm.add(blade);
    this.bodyPivot.add(this.swordArm);

    // Shield + Torch arm (Left)
    this.shieldArm.position.set(0.21, 0.48, 0.1);
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 8), armorMat);
    shield.rotation.x = Math.PI / 2;
    shield.position.z = 0.12;
    addInkOutline(shield, 0.014);
    this.shieldArm.add(shield);

    const torchStick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.28, 5), tunicMat);
    torchStick.position.set(0.06, 0.15, 0.04);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.06, 0.16, 5),
      new THREE.MeshBasicMaterial({ color: 0xffb347 })
    );
    flame.position.set(0.06, 0.34, 0.04);
    this.shieldArm.add(torchStick, flame);
    this.bodyPivot.add(this.shieldArm);

    this.root.add(this.bodyPivot);

    this.healthBar = new HealthBarVisual(0.56, 0.075, 0x5bc96e);
    this.healthBar.group.position.y = 1.15;
    this.root.add(this.healthBar.group);
  }

  update(f: FootmanState, cameraQuat: THREE.Quaternion): void {
    this.root.visible = f.alive;
    if (!f.alive) return;

    this.root.position.set(f.x, f.y, f.z);
    this.bodyPivot.rotation.y = f.yaw;

    const moving = Math.hypot(f.vx, f.vz) > 0.12;
    const stride = moving ? Math.sin(f.walkPhase) * 0.55 : 0;
    this.legL.rotation.x = stride;
    this.legR.rotation.x = -stride;
    this.bodyPivot.position.y = moving ? Math.abs(Math.sin(f.walkPhase)) * 0.05 : 0;

    // Sword swing arc + hit flinch
    const swing = Math.sin(f.swingAnim * Math.PI);
    this.swordArm.rotation.x = -0.35 + swing * 1.45;
    this.swordArm.rotation.z = swing * 0.45;
    this.bodyPivot.rotation.x = -f.hitFlash * 0.26;

    for (const m of this.flashMats) {
      m.emissive.setHex(f.hitFlash > 0.05 ? 0xaa3020 : 0x000000);
      m.emissiveIntensity = f.hitFlash;
    }
    this.healthBar.update(f.hp / f.maxHp, cameraQuat);
  }
}

/**
 * Articulated 3D Cartoon Monster Rigs for all 6 archetypes (+ small slime).
 */
export class EnemyVisual {
  readonly root = new THREE.Group();
  private readonly bodyPivot = new THREE.Group();
  private readonly limbL: THREE.Object3D | null = null;
  private readonly limbR: THREE.Object3D | null = null;
  private readonly wingL: THREE.Object3D | null = null;
  private readonly wingR: THREE.Object3D | null = null;
  private readonly weaponArm: THREE.Object3D | null = null;
  private readonly torchFlame: THREE.Mesh | null = null;
  private readonly healthBar: HealthBarVisual;
  private readonly bodyMats: THREE.MeshToonMaterial[] = [];
  private readonly isSlime: boolean;
  private readonly isBat: boolean;
  private readonly isBoss: boolean;

  constructor(e: EnemyState) {
    this.isSlime = e.type === 'slime' || e.type === 'small_slime';
    this.isBat = e.type === 'bat';
    this.isBoss = e.type === 'boss';

    const eyeMat = new THREE.MeshBasicMaterial({
      color: e.isBoss ? 0xff7722 : e.type === 'knight' ? 0x7ae2ff : 0xffbd4a,
    });

    const addGlowingEyes = (
      parent: THREE.Object3D,
      xSpread: number,
      y: number,
      z: number,
      size = 0.036,
      mat: THREE.Material = eyeMat
    ) => {
      const geo = new THREE.SphereGeometry(size, 6, 5);
      const l = new THREE.Mesh(geo, mat);
      l.position.set(-xSpread, y, z);
      const r = new THREE.Mesh(geo, mat);
      r.position.set(xSpread, y, z);
      parent.add(l, r);
    };

    if (e.type === 'skeleton' || e.type === 'knight') {
      const isKnight = e.type === 'knight';
      const scale = isKnight ? 1.18 : 1.0;
      const boneMat = createCelMaterial({ color: isKnight ? 0x8d99a8 : 0xc9d2de, shadowTint: 0x162036 });
      const ragMat = createCelMaterial({ color: isKnight ? 0x364357 : 0x3b3342, shadowTint: 0x0e1320 });
      this.bodyMats.push(boneMat, ragMat);

      const legGeo = new THREE.CylinderGeometry(0.045, 0.04, 0.34, 5);
      const legL = new THREE.Mesh(legGeo, boneMat);
      legL.position.set(-0.08 * scale, 0.17 * scale, 0);
      const legR = new THREE.Mesh(legGeo, boneMat);
      legR.position.set(0.08 * scale, 0.17 * scale, 0);
      this.limbL = legL;
      this.limbR = legR;
      this.bodyPivot.add(legL, legR);

      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.15 * scale, 0.12 * scale, 0.36 * scale, 6), isKnight ? ragMat : boneMat);
      rib.position.y = 0.48 * scale;
      rib.castShadow = true;
      addInkOutline(rib, 0.016);
      this.bodyPivot.add(rib);

      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.14 * scale, 7, 6), boneMat);
      skull.position.y = 0.78 * scale;
      skull.castShadow = true;
      addInkOutline(skull, 0.015);
      this.bodyPivot.add(skull);
      addGlowingEyes(this.bodyPivot, 0.055 * scale, 0.79 * scale, 0.12 * scale, 0.03 * scale);

      // Crisp jawbone shadow under the skull
      const shadowMat = createCelMaterial({ color: 0x1b1824, shadowTint: 0x07080e });
      const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.15 * scale, 0.04 * scale, 0.11 * scale), shadowMat);
      jaw.position.set(0, 0.675 * scale, 0.085 * scale);
      this.bodyPivot.add(jaw);

      // Tattered dark shoulder collar + cape hanging behind the shoulders
      const capeMat = createCelMaterial({ color: isKnight ? 0x1d2430 : 0x231e2c, shadowTint: 0x07080e });
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.17 * scale, 0.22 * scale, 0.07 * scale, 7), capeMat);
      collar.position.y = 0.66 * scale;
      addInkOutline(collar, 0.012);
      this.bodyPivot.add(collar);
      const cape = new THREE.Mesh(new THREE.BoxGeometry(0.34 * scale, 0.36 * scale, 0.03), capeMat);
      cape.position.set(0, 0.5 * scale, -0.15 * scale);
      cape.rotation.x = 0.12;
      this.bodyPivot.add(cape);
      const tatterGeo = new THREE.ConeGeometry(0.05 * scale, 0.16 * scale, 4);
      for (let i = 0; i < 3; i++) {
        const tatter = new THREE.Mesh(tatterGeo, capeMat);
        tatter.rotation.x = Math.PI + 0.12;
        tatter.rotation.z = (i - 1) * 0.14;
        tatter.position.set((i - 1) * 0.11 * scale, (0.24 - (i === 1 ? 0.05 : 0)) * scale, -0.155 * scale);
        this.bodyPivot.add(tatter);
      }

      if (isKnight) {
        // Horned Iron Helm + Huge Tower Shield
        const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.2, 7), ragMat);
        helm.position.y = 0.96;
        addInkOutline(helm, 0.016);
        this.bodyPivot.add(helm);
        for (const sx of [-0.17, 0.17]) {
          const horn = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.18, 5), boneMat);
          horn.position.set(sx, 1.06, 0);
          horn.rotation.z = sx > 0 ? -0.5 : 0.5;
          this.bodyPivot.add(horn);
        }
        const towerShield = new THREE.Mesh(
          new THREE.BoxGeometry(0.38, 0.62, 0.08),
          createCelMaterial({ color: 0x526175, shadowTint: 0x101726 })
        );
        towerShield.position.set(0.24, 0.54, 0.24);
        towerShield.rotation.y = -0.35;
        towerShield.castShadow = true;
        addInkOutline(towerShield, 0.018);
        // Metallic rim + central boss so the shield reads as armored plate
        const steelMat = createCelMaterial({ color: 0xb4c2d3, shadowTint: 0x1a2438 });
        const rimH = new THREE.BoxGeometry(0.42, 0.035, 0.1);
        const rimV = new THREE.BoxGeometry(0.035, 0.62, 0.1);
        const rimTop = new THREE.Mesh(rimH, steelMat);
        rimTop.position.y = 0.3;
        const rimBot = new THREE.Mesh(rimH, steelMat);
        rimBot.position.y = -0.3;
        const rimL = new THREE.Mesh(rimV, steelMat);
        rimL.position.x = -0.195;
        const rimR = new THREE.Mesh(rimV, steelMat);
        rimR.position.x = 0.195;
        const boss = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), steelMat);
        boss.scale.z = 0.55;
        boss.position.z = 0.055;
        addInkOutline(boss, 0.01);
        towerShield.add(rimTop, rimBot, rimL, rimR, boss);
        this.bodyPivot.add(towerShield);
      }

      const arm = new THREE.Group();
      arm.position.set(-0.22 * scale, 0.58 * scale, 0.06);
      if (e.hasTorch) {
        const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 5), ragMat);
        stick.rotation.x = 0.55;
        stick.position.set(0, 0.12, 0.12);
        const flame = new THREE.Mesh(
          new THREE.ConeGeometry(0.08, 0.22, 5),
          new THREE.MeshBasicMaterial({ color: 0xffa638 })
        );
        flame.position.set(0, 0.26, 0.2);
        const halo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: getGlow(),
            color: 0xff9b38,
            transparent: true,
            opacity: 0.72,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        halo.position.copy(flame.position);
        halo.scale.set(0.8, 0.8, 1);
        arm.add(stick, flame, halo);
        this.torchFlame = flame;
      } else {
        const sword = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.42, 0.08), boneMat);
        sword.rotation.x = 0.75;
        sword.position.set(0, 0.12, 0.18);
        arm.add(sword);
      }
      this.weaponArm = arm;
      this.bodyPivot.add(arm);
    } else if (e.type === 'rat') {
      const furMat = createCelMaterial({ color: 0x5e4d4b, shadowTint: 0x161420 });
      this.bodyMats.push(furMat);

      const body = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), furMat);
      body.scale.set(0.95, 0.78, 1.55);
      body.position.set(0, 0.2, 0);
      body.castShadow = true;
      addInkOutline(body, 0.016);
      this.bodyPivot.add(body);

      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 6), furMat);
      snout.rotation.x = Math.PI / 2;
      snout.position.set(0, 0.2, 0.34);
      this.bodyPivot.add(snout);

      const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.035, 0.44, 5), furMat);
      tail.rotation.x = -Math.PI / 2.3;
      tail.position.set(0, 0.22, -0.4);
      this.limbL = tail;
      this.bodyPivot.add(tail);

      // Pointed ears
      const earGeo = new THREE.ConeGeometry(0.06, 0.15, 5);
      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(earGeo, furMat);
        ear.position.set(sx * 0.1, 0.4, 0.17);
        ear.rotation.z = -sx * 0.3;
        ear.rotation.x = -0.15;
        this.bodyPivot.add(ear);
      }

      // Glowing crimson-amber eyes
      const ratEyeMat = new THREE.MeshBasicMaterial({ color: 0xff3a1c });
      addGlowingEyes(this.bodyPivot, 0.065, 0.26, 0.29, 0.042, ratEyeMat);
      const ratPupilMat = new THREE.MeshBasicMaterial({ color: 0xffb040 });
      addGlowingEyes(this.bodyPivot, 0.065, 0.26, 0.32, 0.02, ratPupilMat);
    } else if (this.isSlime) {
      const sc = e.type === 'small_slime' ? 0.62 : 1.05;
      const gooMat = createCelMaterial({
        color: 0x4f8f5c,
        transparent: true,
        opacity: 0.86,
        shadowTint: 0x112b22,
      });
      this.bodyMats.push(gooMat);

      const blob = new THREE.Mesh(new THREE.SphereGeometry(0.36 * sc, 9, 7), gooMat);
      blob.scale.set(1.15, 0.85, 1.15);
      blob.position.y = 0.28 * sc;
      blob.castShadow = true;
      addInkOutline(blob, 0.018 * sc, 0x0b1f15);
      this.bodyPivot.add(blob);

      const core = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.14 * sc, 0),
        createCelMaterial({ color: 0x2a5438, shadowTint: 0x0a1c14 })
      );
      core.position.y = 0.26 * sc;
      this.bodyPivot.add(core);
      addGlowingEyes(this.bodyPivot, 0.11 * sc, 0.33 * sc, 0.28 * sc, 0.04 * sc);
    } else if (this.isBat) {
      const batMat = createCelMaterial({ color: 0x3a3247, shadowTint: 0x0d0c18 });
      this.bodyMats.push(batMat);

      const torso = new THREE.Mesh(new THREE.SphereGeometry(0.16, 7, 6), batMat);
      torso.scale.set(0.9, 1.0, 1.3);
      torso.castShadow = true;
      addInkOutline(torso, 0.016);
      this.bodyPivot.add(torso);

      const wingGeo = new THREE.BoxGeometry(0.48, 0.03, 0.24);
      wingGeo.translate(0.24, 0, 0);
      const wingR = new THREE.Mesh(wingGeo, batMat);
      wingR.position.set(0.08, 0.04, 0);
      wingR.castShadow = true;
      addInkOutline(wingR, 0.012);

      const wingGeoL = new THREE.BoxGeometry(0.48, 0.03, 0.24);
      wingGeoL.translate(-0.24, 0, 0);
      const wingL = new THREE.Mesh(wingGeoL, batMat);
      wingL.position.set(-0.08, 0.04, 0);
      wingL.castShadow = true;
      addInkOutline(wingL, 0.012);

      // Angled, swept wing tips (flap with the wings)
      const tipGeo = new THREE.ConeGeometry(0.07, 0.24, 4);
      const tipR = new THREE.Mesh(tipGeo, batMat);
      tipR.scale.y = 1;
      tipR.rotation.set(0, 0.5, -Math.PI / 2 + 0.25);
      tipR.position.set(0.55, 0.0, -0.02);
      wingR.add(tipR);
      const tipL = new THREE.Mesh(tipGeo, batMat);
      tipL.rotation.set(0, -0.5, Math.PI / 2 - 0.25);
      tipL.position.set(-0.55, 0.0, -0.02);
      wingL.add(tipL);

      // Pointed bat ears
      const batEarGeo = new THREE.ConeGeometry(0.05, 0.16, 4);
      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(batEarGeo, batMat);
        ear.position.set(sx * 0.08, 0.2, 0.1);
        ear.rotation.z = -sx * 0.22;
        this.bodyPivot.add(ear);
      }

      this.wingL = wingL;
      this.wingR = wingR;
      this.bodyPivot.add(wingL, wingR);
      addGlowingEyes(this.bodyPivot, 0.055, 0.05, 0.16, 0.032);
    } else {
      // BOSS: Dread Bone Giant
      const giantMat = createCelMaterial({ color: 0x8f99a8, shadowTint: 0x161d2e });
      const armorMat = createCelMaterial({ color: 0x3b2c35, shadowTint: 0x0d0c14 });
      this.bodyMats.push(giantMat, armorMat);

      const legGeo = new THREE.CylinderGeometry(0.18, 0.16, 0.72, 6);
      const legL = new THREE.Mesh(legGeo, giantMat);
      legL.position.set(-0.25, 0.36, 0);
      legL.castShadow = true;
      const legR = new THREE.Mesh(legGeo, giantMat);
      legR.position.set(0.25, 0.36, 0);
      legR.castShadow = true;
      this.limbL = legL;
      this.limbR = legR;
      this.bodyPivot.add(legL, legR);

      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.34, 0.92, 7), armorMat);
      torso.position.y = 1.08;
      torso.castShadow = true;
      addInkOutline(torso, 0.028);
      this.bodyPivot.add(torso);

      // Glowing magma/fire core inside giant ribcage
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 0),
        new THREE.MeshBasicMaterial({ color: 0xff8c2b })
      );
      core.position.set(0, 1.08, 0.26);
      this.bodyPivot.add(core);

      // Tattered dark pauldrons + shoulder cape framing the flaming ribcage
      const pauldronGeo = new THREE.DodecahedronGeometry(0.26, 0);
      const tatterGeo = new THREE.ConeGeometry(0.07, 0.3, 4);
      for (const sx of [-1, 1]) {
        const pauldron = new THREE.Mesh(pauldronGeo, armorMat);
        pauldron.scale.set(1.15, 0.8, 1.0);
        pauldron.position.set(sx * 0.56, 1.5, 0);
        pauldron.castShadow = true;
        addInkOutline(pauldron, 0.022);
        this.bodyPivot.add(pauldron);

        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 5), giantMat);
        spike.position.set(sx * 0.62, 1.74, 0);
        spike.rotation.z = -sx * 0.5;
        this.bodyPivot.add(spike);

        for (let i = 0; i < 3; i++) {
          const tatter = new THREE.Mesh(tatterGeo, armorMat);
          tatter.rotation.x = Math.PI;
          tatter.rotation.z = sx * (i - 1) * 0.12;
          tatter.position.set(sx * (0.5 + i * 0.07), 1.2 - (i === 1 ? 0.06 : 0), 0.0);
          this.bodyPivot.add(tatter);
        }
      }
      const bossCape = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.8, 0.05), armorMat);
      bossCape.position.set(0, 1.18, -0.38);
      bossCape.rotation.x = 0.1;
      this.bodyPivot.add(bossCape);
      for (let i = 0; i < 5; i++) {
        const tatter = new THREE.Mesh(tatterGeo, armorMat);
        tatter.rotation.x = Math.PI + 0.1;
        tatter.position.set((i - 2) * 0.2, 0.68 - (i % 2) * 0.07, -0.4);
        this.bodyPivot.add(tatter);
      }

      const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), giantMat);
      head.position.set(0, 1.72, 0.08);
      head.castShadow = true;
      addInkOutline(head, 0.025);
      this.bodyPivot.add(head);
      addGlowingEyes(this.bodyPivot, 0.1, 1.74, 0.3, 0.055);

      for (const hx of [-0.26, 0.26]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.44, 5), giantMat);
        horn.position.set(hx, 1.98, 0.05);
        horn.rotation.z = hx > 0 ? -0.45 : 0.45;
        this.bodyPivot.add(horn);
      }

      const clubArm = new THREE.Group();
      clubArm.position.set(-0.55, 1.32, 0.1);
      const club = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.07, 1.15, 6), armorMat);
      club.rotation.x = 0.85;
      club.position.set(0, -0.1, 0.45);
      club.castShadow = true;
      addInkOutline(club, 0.02);
      clubArm.add(club);
      this.weaponArm = clubArm;
      this.bodyPivot.add(clubArm);
    }

    this.root.add(this.bodyPivot);

    const barW = this.isBoss ? 1.35 : e.type === 'small_slime' ? 0.42 : 0.62;
    this.healthBar = new HealthBarVisual(barW, this.isBoss ? 0.11 : 0.075, this.isBoss ? 0xff9233 : 0xd9483b);
    this.healthBar.group.position.y = this.isBoss ? 2.45 : this.isBat ? 0.52 : 1.16;
    this.root.add(this.healthBar.group);
  }

  update(e: EnemyState, time: number, cameraQuat: THREE.Quaternion): void {
    this.root.position.set(e.x, e.y, e.z);

    if (e.dying) {
      const p = THREE.MathUtils.clamp(e.deathTimer / 0.42, 0, 1);
      this.bodyPivot.scale.setScalar(Math.max(0.01, 1 - p));
      this.bodyPivot.rotation.x = p * 1.1;
      this.healthBar.group.visible = false;
      return;
    }

    this.bodyPivot.rotation.y = e.yaw;
    this.bodyPivot.rotation.x = -e.hitFlash * 0.25;

    if (this.isBat) {
      const flap = Math.sin(e.walkPhase * 1.8) * 0.72;
      if (this.wingL) this.wingL.rotation.z = flap;
      if (this.wingR) this.wingR.rotation.z = -flap;
      this.bodyPivot.position.y = Math.sin(e.walkPhase * 0.9) * 0.12;
      this.bodyPivot.scale.setScalar(1);
    } else if (this.isSlime) {
      const sq = Math.sin(e.walkPhase * 1.3);
      this.bodyPivot.scale.set(1 + sq * 0.14, 1 - sq * 0.16, 1 + sq * 0.14);
      this.bodyPivot.position.y = Math.max(0, -sq * 0.12);
    } else if (e.type === 'rat') {
      this.bodyPivot.position.y = Math.abs(Math.sin(e.walkPhase * 1.8)) * 0.08;
      if (this.limbL) this.limbL.rotation.y = Math.sin(e.walkPhase * 2.2) * 0.45;
      this.bodyPivot.scale.setScalar(1);
    } else {
      const stride = e.engagedFootmanId ? 0 : Math.sin(e.walkPhase) * 0.58;
      if (this.limbL) this.limbL.rotation.x = stride;
      if (this.limbR) this.limbR.rotation.x = -stride;
      this.bodyPivot.position.y = Math.abs(stride) * 0.08;
      this.bodyPivot.scale.setScalar(1);
    }

    if (this.weaponArm) {
      const swing = Math.sin(e.attackAnim * Math.PI) * 1.25;
      this.weaponArm.rotation.x = swing;
    }
    if (this.torchFlame) {
      this.torchFlame.scale.y = 0.85 + Math.sin(time * 15 + e.x) * 0.25;
    }

    // Hit flash + frost slow tint
    for (const m of this.bodyMats) {
      if (e.hitFlash > 0.05) {
        m.emissive.setHex(0xffc99e);
        m.emissiveIntensity = e.hitFlash * 0.9;
      } else if (e.slowTimer > 0) {
        m.emissive.setHex(0x479ec4);
        m.emissiveIntensity = 0.42;
      } else {
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
      }
    }

    this.healthBar.update(e.hp / e.maxHp, cameraQuat, this.isBoss);
  }
}
