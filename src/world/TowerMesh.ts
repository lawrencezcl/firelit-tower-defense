import * as THREE from 'three';
import { addInkOutline, createCelMaterial } from '../render/celMaterial';
import { createGlowSpriteTexture, createStoneBlockTexture, createWoodGrainTexture } from '../render/textures';
import type { TowerState, TowerType } from '../core/types';

let sharedStoneTex: THREE.CanvasTexture | null = null;
let sharedWoodTex: THREE.CanvasTexture | null = null;
let sharedGlowTex: THREE.CanvasTexture | null = null;

function ensureTextures() {
  if (!sharedStoneTex) sharedStoneTex = createStoneBlockTexture(0x4a5568);
  if (!sharedWoodTex) sharedWoodTex = createWoodGrainTexture(0x5b402d);
  if (!sharedGlowTex) sharedGlowTex = createGlowSpriteTexture();
  return { stoneTex: sharedStoneTex, woodTex: sharedWoodTex, glowTex: sharedGlowTex };
}

interface ArcherPuppet {
  root: THREE.Group;
  bowArm: THREE.Group;
}

export class TowerVisual {
  readonly root = new THREE.Group();
  readonly pickMeshes: THREE.Mesh[] = [];

  private readonly scaffoldGroup = new THREE.Group();
  private readonly buildSections: { group: THREE.Group; restY: number; delay: number }[] = [];
  private readonly turretGroup = new THREE.Group();
  private readonly cannonBarrelGroup = new THREE.Group();
  private readonly archers: ArcherPuppet[] = [];
  private readonly stormCrystalGroup = new THREE.Group();
  private readonly stormRings: THREE.Mesh[] = [];
  private readonly flameMeshes: { mesh: THREE.Mesh; phase: number }[] = [];
  private brazierHalo: THREE.Sprite | null = null;
  private groundPool: THREE.Mesh | null = null;
  private rallyFlagGroup: THREE.Group | null = null;

  private builtTier = 0;
  private readonly towerType: TowerType;
  private readonly towerId: string;
  private readonly padId: string;

  constructor(tower: TowerState) {
    this.towerType = tower.type;
    this.towerId = tower.id;
    this.padId = tower.padId;
    this.root.position.set(tower.x, tower.y, tower.z);
    this.buildScaffolding();
    this.rebuildForTier(tower.tier);
  }

  getBrazierWorldOffset(tier: number): { y: number; color: number; intensity: number; distance: number } {
    if (this.towerType === 'storm') {
      return { y: 2.3 + tier * 0.45, color: 0x76dcff, intensity: 18 + tier * 6, distance: 10.5 + tier * 1.5 };
    }
    if (this.towerType === 'guard') {
      return { y: 1.45 + tier * 0.25, color: 0xff9b3c, intensity: 22 + tier * 6, distance: 11.5 + tier * 1.5 };
    }
    if (this.towerType === 'bombard') {
      return { y: 1.55 + tier * 0.28, color: 0xff8a2b, intensity: 24 + tier * 6, distance: 12 + tier * 1.5 };
    }
    return { y: 2.0 + tier * 0.35, color: 0xff9f40, intensity: 22 + tier * 6, distance: 11.5 + tier * 1.5 };
  }

  private buildScaffolding(): void {
    const woodMat = createCelMaterial({ color: 0x7a593c, shadowTint: 0x161218 });
    for (const [x, z] of [
      [-0.78, -0.78],
      [0.78, -0.78],
      [-0.78, 0.78],
      [0.78, 0.78],
    ]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.5, 5), woodMat);
      pole.position.set(x, 1.25, z);
      this.scaffoldGroup.add(pole);
    }
    for (const y of [0.7, 1.55, 2.2]) {
      const bar1 = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.06, 0.06), woodMat);
      bar1.position.set(0, y, 0.78);
      const bar2 = bar1.clone();
      bar2.position.z = -0.78;
      this.scaffoldGroup.add(bar1, bar2);
    }
    this.root.add(this.scaffoldGroup);
  }

  rebuildForTier(tier: 1 | 2 | 3): void {
    if (this.builtTier === tier) return;
    this.builtTier = tier;

    // Clear old structural sections (preserve scaffoldGroup & rallyFlagGroup)
    for (const sec of this.buildSections) {
      this.root.remove(sec.group);
    }
    this.buildSections.length = 0;
    this.pickMeshes.length = 0;
    this.archers.length = 0;
    this.stormRings.length = 0;
    this.flameMeshes.length = 0;
    this.turretGroup.clear();
    this.cannonBarrelGroup.clear();
    this.stormCrystalGroup.clear();
    if (this.groundPool) {
      this.root.remove(this.groundPool);
      this.groundPool = null;
    }

    const { stoneTex, woodTex, glowTex } = ensureTextures();
    const stoneMat = createCelMaterial({ color: 0x8e9aab, map: stoneTex, shadowTint: 0x142036 });
    const darkStoneMat = createCelMaterial({ color: 0x5c6778, map: stoneTex, shadowTint: 0x0e1524 });
    const woodMat = createCelMaterial({ color: 0xffffff, map: woodTex, shadowTint: 0x1a1314 });
    const ironMat = createCelMaterial({ color: 0x353c48, shadowTint: 0x0b0f18 });
    const brassMat = createCelMaterial({ color: 0xb88946, shadowTint: 0x1c1710 });
    const cloakMat = createCelMaterial({ color: 0x3e5c4a, shadowTint: 0x101c1a });
    const skinMat = createCelMaterial({ color: 0xd9b391, shadowTint: 0x362428 });

    // Ground light pool decal beneath every tower
    const poolColor = this.towerType === 'storm' ? 0x5cc9ff : 0xff9f45;
    const poolMat = new THREE.MeshBasicMaterial({
      map: glowTex,
      color: poolColor,
      transparent: true,
      opacity: 0.25 + tier * 0.07,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.groundPool = new THREE.Mesh(new THREE.PlaneGeometry(4.2 + tier * 0.7, 4.2 + tier * 0.7), poolMat);
    this.groundPool.rotation.x = -Math.PI / 2;
    this.groundPool.position.y = -0.18;
    this.root.add(this.groundPool);

    const registerSection = (g: THREE.Group, delay: number) => {
      this.root.add(g);
      this.buildSections.push({ group: g, restY: g.position.y, delay });
      g.traverse((obj) => {
        if (obj instanceof THREE.Mesh && !obj.name.endsWith('_ink')) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          obj.userData = { padId: this.padId, towerId: this.towerId };
          this.pickMeshes.push(obj);
        }
      });
    };

    const addBrazier = (parent: THREE.Group, x: number, y: number, z: number, scale: number, isCold = false) => {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * scale, 0.12 * scale, 0.2 * scale, 6), ironMat);
      bowl.position.set(x, y, z);
      addInkOutline(bowl, 0.018);
      parent.add(bowl);

      const flameCol = isCold ? 0x7ae2ff : 0xff9c3b;
      for (let i = 0; i < 2; i++) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry((0.15 - i * 0.04) * scale, (0.42 - i * 0.08) * scale, 5),
          new THREE.MeshBasicMaterial({ color: i === 0 ? flameCol : 0xffe494 })
        );
        cone.position.set(x, y + (0.24 + i * 0.05) * scale, z);
        parent.add(cone);
        this.flameMeshes.push({ mesh: cone, phase: x * 3 + i });
      }

      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: flameCol,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      halo.position.set(x, y + 0.26 * scale, z);
      halo.scale.set(1.5 * scale, 1.5 * scale, 1);
      parent.add(halo);
      this.brazierHalo = halo;
    };

    if (this.towerType === 'archer') {
      // Base section: stone plinth (taller & stone-clad at tier 2/3) + timber stilts
      const base = new THREE.Group();
      if (tier >= 2) {
        const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.85, 0.75 + (tier - 2) * 0.35, 6), stoneMat);
        plinth.position.y = (0.75 + (tier - 2) * 0.35) * 0.5;
        addInkOutline(plinth, 0.024);
        base.add(plinth);
      }
      const postH = 1.25 + tier * 0.28;
      for (const [px, pz] of [
        [-0.48, -0.48],
        [0.48, -0.48],
        [-0.48, 0.48],
        [0.48, 0.48],
      ]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, postH, 6), woodMat);
        post.position.set(px, postH * 0.5, pz);
        addInkOutline(post, 0.018);
        base.add(post);
      }
      registerSection(base, 0.0);

      // Platform & parapet section
      const deckY = postH;
      const deckGroup = new THREE.Group();
      const deck = new THREE.Mesh(new THREE.BoxGeometry(1.36 + tier * 0.08, 0.18, 1.36 + tier * 0.08), woodMat);
      deck.position.y = deckY;
      addInkOutline(deck, 0.022);
      deckGroup.add(deck);

      // Parapet / Battlements
      const railH = tier >= 2 ? 0.36 : 0.24;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(1.32, railH, 0.12),
          tier === 3 ? stoneMat : woodMat
        );
        rail.position.set(Math.sin(a) * 0.62, deckY + railH * 0.5 + 0.06, Math.cos(a) * 0.62);
        rail.rotation.y = a;
        addInkOutline(rail, 0.018);
        deckGroup.add(rail);
      }
      if (tier >= 2) {
        const roof = new THREE.Mesh(
          new THREE.ConeGeometry(1.08, 0.72 + (tier - 2) * 0.18, 4),
          createCelMaterial({ color: tier === 3 ? 0x6b2f28 : 0x5c4330, shadowTint: 0x16121a })
        );
        roof.position.y = deckY + 1.25;
        roof.rotation.y = Math.PI / 4;
        addInkOutline(roof, 0.022);
        deckGroup.add(roof);
        for (const [rx, rz] of [
          [-0.55, -0.55],
          [0.55, -0.55],
          [-0.55, 0.55],
          [0.55, 0.55],
        ]) {
          const rp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.95, 5), woodMat);
          rp.position.set(rx, deckY + 0.52, rz);
          deckGroup.add(rp);
        }
      }

      addBrazier(deckGroup, 0.42, deckY + 0.24, 0.42, 0.75 + tier * 0.22);
      registerSection(deckGroup, 0.14);

      // Animated Archers (1 -> 2 -> 3)
      const archerGroup = new THREE.Group();
      const offsets: [number, number][] =
        tier === 1
          ? [[-0.08, -0.05]]
          : tier === 2
            ? [[-0.24, -0.15], [0.22, -0.22]]
            : [[-0.26, -0.18], [0.24, -0.22], [-0.08, 0.22]];
      for (const [ax, az] of offsets) {
        const pRoot = new THREE.Group();
        pRoot.position.set(ax, deckY + 0.1, az);
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.42, 6), cloakMat);
        body.position.y = 0.21;
        addInkOutline(body, 0.015);
        pRoot.add(body);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 6), skinMat);
        head.position.y = 0.48;
        pRoot.add(head);
        const hood = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.22, 6), cloakMat);
        hood.position.set(0, 0.55, -0.02);
        hood.rotation.x = -0.22;
        pRoot.add(hood);

        const bowArm = new THREE.Group();
        bowArm.position.set(0.1, 0.34, 0.12);
        const bow = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 5, 10, Math.PI * 1.15), woodMat);
        bow.rotation.y = Math.PI / 2;
        bow.rotation.z = -Math.PI * 0.55;
        bowArm.add(bow);
        const arrow = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.34, 4), woodMat);
        arrow.rotation.x = Math.PI / 2;
        arrow.position.z = 0.08;
        bowArm.add(arrow);
        pRoot.add(bowArm);

        archerGroup.add(pRoot);
        this.archers.push({ root: pRoot, bowArm });
      }
      registerSection(archerGroup, 0.26);
    } else if (this.towerType === 'bombard') {
      // Squat armored stone bastion
      const base = new THREE.Group();
      const baseH = 0.88 + tier * 0.22;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.78 + tier * 0.06, 0.96 + tier * 0.06, baseH, 8), stoneMat);
      body.position.y = baseH * 0.5;
      addInkOutline(body, 0.026);
      base.add(body);

      if (tier >= 2) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.86 + tier * 0.05, 0.88 + tier * 0.05, 0.18, 8), ironMat);
        band.position.y = baseH * 0.65;
        addInkOutline(band, 0.018);
        base.add(band);
      }
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.24), darkStoneMat);
        merlon.position.set(Math.cos(a) * (0.72 + tier * 0.05), baseH + 0.12, Math.sin(a) * (0.72 + tier * 0.05));
        merlon.rotation.y = -a;
        base.add(merlon);
      }
      addBrazier(base, -0.52, baseH + 0.14, 0.42, 0.8 + tier * 0.22);
      registerSection(base, 0.0);

      // Swiveling cannon turret
      const turretWrapper = new THREE.Group();
      this.turretGroup.position.set(0, baseH + 0.24, 0);
      const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.72), tier === 3 ? ironMat : woodMat);
      addInkOutline(carriage, 0.02);
      this.turretGroup.add(carriage);

      const barrelOffsets = tier === 3 ? [-0.16, 0.16] : [0];
      for (const bx of barrelOffsets) {
        const barrel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.16 + tier * 0.02, 0.22 + tier * 0.02, 0.88 + tier * 0.12, 8),
          ironMat
        );
        barrel.rotation.x = Math.PI / 2 - 0.18;
        barrel.position.set(bx, 0.14, 0.34);
        addInkOutline(barrel, 0.02);
        this.cannonBarrelGroup.add(barrel);

        const muzzleRing = new THREE.Mesh(new THREE.TorusGeometry(0.17 + tier * 0.02, 0.035, 6, 10), brassMat);
        muzzleRing.position.set(bx, 0.22, 0.76 + tier * 0.06);
        this.cannonBarrelGroup.add(muzzleRing);
      }
      this.turretGroup.add(this.cannonBarrelGroup);
      turretWrapper.add(this.turretGroup);
      registerSection(turretWrapper, 0.18);
    } else if (this.towerType === 'storm') {
      // Dark stone obelisk + cold blue crystal + orbiting runes
      const base = new THREE.Group();
      const obeliskH = 1.45 + tier * 0.36;
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.85, 0.42, 6), darkStoneMat);
      ped.position.y = 0.21;
      addInkOutline(ped, 0.024);
      base.add(ped);

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.28 + tier * 0.04, 0.52 + tier * 0.04, obeliskH, 6), darkStoneMat);
      shaft.position.y = 0.42 + obeliskH * 0.5;
      addInkOutline(shaft, 0.024);
      base.add(shaft);

      // Capture prongs at apex
      const apexY = 0.42 + obeliskH;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const prong = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.55 + tier * 0.1, 4), ironMat);
        prong.position.set(Math.cos(a) * 0.32, apexY + 0.18, Math.sin(a) * 0.32);
        prong.rotation.z = -Math.cos(a) * 0.35;
        prong.rotation.x = Math.sin(a) * 0.35;
        base.add(prong);
      }
      registerSection(base, 0.0);

      const crystalWrapper = new THREE.Group();
      this.stormCrystalGroup.position.set(0, apexY + 0.52, 0);
      const crystalMat = new THREE.MeshBasicMaterial({ color: 0x8ce6ff });
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.32 + tier * 0.08, 0), crystalMat);
      crystal.scale.set(0.85, 1.45, 0.85);
      addInkOutline(crystal, 0.022, 0x0b1f33);
      this.stormCrystalGroup.add(crystal);

      if (tier >= 2) {
        for (let r = 0; r < tier - 1; r++) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46 + r * 0.16, 0.03, 5, 16), brassMat);
          ring.rotation.x = Math.PI / 3 + r * 0.6;
          this.stormCrystalGroup.add(ring);
          this.stormRings.push(ring);
        }
      }

      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: 0x76dcff,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      halo.scale.set(1.8 + tier * 0.4, 1.8 + tier * 0.4, 1);
      this.stormCrystalGroup.add(halo);
      this.brazierHalo = halo;

      crystalWrapper.add(this.stormCrystalGroup);
      registerSection(crystalWrapper, 0.22);
    } else {
      // GUARD POST: Fortified barracks with doorway lantern, banner & armor shields
      const base = new THREE.Group();
      const hallH = 0.92 + tier * 0.18;
      const hall = new THREE.Mesh(new THREE.BoxGeometry(1.36 + tier * 0.08, hallH, 1.18 + tier * 0.06), stoneMat);
      hall.position.y = hallH * 0.5;
      addInkOutline(hall, 0.024);
      base.add(hall);

      const doorway = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.62, 0.14),
        new THREE.MeshBasicMaterial({ color: 0xffaa48 })
      );
      doorway.position.set(0, 0.31, 0.58 + tier * 0.03);
      base.add(doorway);

      const roofColor = tier === 1 ? 0x624432 : tier === 2 ? 0x6f312b : 0x803728;
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(1.12 + tier * 0.08, 0.78 + tier * 0.14, 4),
        createCelMaterial({ color: roofColor, shadowTint: 0x16121e })
      );
      roof.position.y = hallH + 0.42;
      roof.rotation.y = Math.PI / 4;
      addInkOutline(roof, 0.024);
      base.add(roof);

      // Mounted shields on front facade at higher tiers
      for (let i = 0; i < tier; i++) {
        const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 8), i === 2 ? brassMat : ironMat);
        sh.rotation.x = Math.PI / 2;
        sh.position.set((i - (tier - 1) * 0.5) * 0.4, hallH * 0.75, 0.62);
        base.add(sh);
      }

      // Banner pole
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.65 + tier * 0.25, 5), woodMat);
      pole.position.set(-0.62, (1.65 + tier * 0.25) * 0.5, 0.45);
      base.add(pole);
      const banner = new THREE.Mesh(
        new THREE.PlaneGeometry(0.36, 0.68),
        createCelMaterial({ color: 0x8c2e28, side: THREE.DoubleSide, shadowTint: 0x16101a })
      );
      banner.position.set(-0.44, 1.38 + tier * 0.22, 0.45);
      base.add(banner);

      addBrazier(base, 0.58, hallH * 0.85, 0.56, 0.75 + tier * 0.2);
      registerSection(base, 0.0);
    }
  }

  update(tower: TowerState, time: number, showRallyFlag: boolean): void {
    if (this.builtTier !== tower.tier) {
      this.rebuildForTier(tower.tier);
    }

    // Build animation: scaffolding visible while < 1, sections drop cleanly into place
    const bp = tower.buildProgress;
    this.scaffoldGroup.visible = bp < 0.99;
    this.scaffoldGroup.position.y = bp > 0.8 ? -((bp - 0.8) / 0.2) * 1.4 : 0;

    for (const sec of this.buildSections) {
      const local = THREE.MathUtils.clamp((bp - sec.delay) / Math.max(0.25, 1 - sec.delay), 0, 1);
      const easeOut = 1 - Math.pow(1 - local, 3);
      sec.group.position.y = sec.restY + (1 - easeOut) * 2.1;
      sec.group.scale.setScalar(0.35 + 0.65 * easeOut);
    }

    // Aim & fire animation
    if (this.towerType === 'archer') {
      for (let i = 0; i < this.archers.length; i++) {
        const ar = this.archers[i];
        ar.root.rotation.y = tower.aimYaw;
        const drawBack = Math.sin(tower.attackAnim * Math.PI) * 0.22;
        ar.bowArm.position.z = 0.12 - drawBack;
      }
    } else if (this.towerType === 'bombard') {
      this.turretGroup.rotation.y = tower.aimYaw;
      this.cannonBarrelGroup.position.z = -tower.recoil * 0.34;
    } else if (this.towerType === 'storm') {
      const charge = tower.chargeProgress;
      this.stormCrystalGroup.rotation.y = time * (1.2 + charge * 3.8);
      this.stormCrystalGroup.position.y = 2.4 + tower.tier * 0.36 + Math.sin(time * 3.5) * 0.1;
      const pulse = 1 + charge * 0.26 + Math.sin(time * 10) * 0.05;
      this.stormCrystalGroup.scale.setScalar(pulse);
      for (let i = 0; i < this.stormRings.length; i++) {
        this.stormRings[i].rotation.z = time * (1.8 + i * 0.9);
        this.stormRings[i].rotation.y = time * 1.1;
      }
    } else if (this.towerType === 'guard') {
      if (showRallyFlag) {
        if (!this.rallyFlagGroup) {
          this.rallyFlagGroup = new THREE.Group();
          const pole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.03, 0.03, 1.05, 5),
            new THREE.MeshBasicMaterial({ color: 0xe2c786 })
          );
          pole.position.y = 0.52;
          const flag = new THREE.Mesh(
            new THREE.PlaneGeometry(0.42, 0.28),
            new THREE.MeshBasicMaterial({ color: 0xffb84d, side: THREE.DoubleSide })
          );
          flag.position.set(0.21, 0.88, 0);
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(0.32, 0.42, 16),
            new THREE.MeshBasicMaterial({ color: 0xffd175, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.y = 0.06;
          this.rallyFlagGroup.add(pole, flag, ring);
          this.root.parent?.add(this.rallyFlagGroup);
        }
        this.rallyFlagGroup.visible = true;
        this.rallyFlagGroup.position.set(tower.rallyX, 0.05, tower.rallyZ);
      } else if (this.rallyFlagGroup) {
        this.rallyFlagGroup.visible = false;
      }
    }

    // Flame flicker
    for (const f of this.flameMeshes) {
      f.mesh.scale.y = 0.88 + Math.sin(time * 14 + f.phase) * 0.22;
      f.mesh.rotation.z = Math.sin(time * 10 + f.phase) * 0.14;
    }
    if (this.brazierHalo) {
      const m = this.brazierHalo.material as THREE.SpriteMaterial;
      m.opacity = 0.62 + 0.16 * Math.sin(time * 11 + this.root.position.x);
    }
  }

  dispose(parent: THREE.Group): void {
    parent.remove(this.root);
    if (this.rallyFlagGroup) {
      parent.remove(this.rallyFlagGroup);
    }
  }
}
