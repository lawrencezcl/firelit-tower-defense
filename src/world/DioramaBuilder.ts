import * as THREE from 'three';
import { addInkOutline, createCelMaterial } from '../render/celMaterial';
import {
  createCliffLayerTexture,
  createCobbledRoadTextures,
  createGlowSpriteTexture,
  createPaintedTerrainTexture,
  createStoneBlockTexture,
  createWoodGrainTexture,
} from '../render/textures';
import { RoadSpline } from '../core/math';
import type { BuildPadSpec, LevelSpec, PropSpec } from '../core/types';

export interface PadVisual {
  pad: BuildPadSpec;
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  hoverGlow: THREE.Mesh;
}

interface CrumbleChunk {
  group: THREE.Group;
  restPos: THREE.Vector3;
  restRot: THREE.Euler;
  fallOffset: THREE.Vector3;
  tumbleAxis: THREE.Vector3;
  delay: number;
}

/**
 * Builds the 90s hand-drawn miniature diorama:
 * - Thick layered rock & earth floating slab with stratified cliff faces
 * - Winding cobbled road with ruts, mud shoulders, and fire-reflective puddles
 * - Moonlit stream with animated shimmering water & arched stone bridge
 * - Dark monster spawn cave mouth & ruined Keep Gate with Great Beacon flame
 * - Raised stone build pads + all rich medieval ruins & props
 * - Supports full crumble & rebuild level transitions!
 */
export class DioramaBuilder {
  readonly root = new THREE.Group();
  readonly padVisuals = new Map<string, PadVisual>();
  readonly padPickMeshes: THREE.Mesh[] = [];
  readonly terrainPickMeshes: THREE.Mesh[] = [];
  readonly brazierPositions: THREE.Vector3[] = [];
  readonly hollowMistPoints: THREE.Vector3[] = [];

  private readonly chunks: CrumbleChunk[] = [];
  private readonly flameTongues: { mesh: THREE.Mesh; baseScale: THREE.Vector3; phase: number }[] = [];
  private beaconHalo: THREE.Sprite | null = null;
  private streamMesh: THREE.Mesh | null = null;
  private puddleMaterial: THREE.MeshStandardMaterial | null = null;
  private bannerMeshes: { mesh: THREE.Mesh; phase: number }[] = [];
  private beaconPos = new THREE.Vector3(10, 2.8, 0);

  private disposableTextures: THREE.Texture[] = [];
  private disposableGeos: THREE.BufferGeometry[] = [];
  private disposableMats: THREE.Material[] = [];

  getBeaconLightPosition(): THREE.Vector3 {
    return this.beaconPos;
  }

  build(level: LevelSpec): { roadSpline: RoadSpline; pads: BuildPadSpec[] } {
    this.clear();

    const p = level.palette;
    const roadSpline = new RoadSpline(level.roadWaypoints);
    const streamSpline = new RoadSpline(level.streamWaypoints);

    // Generate hand-painted textures for this level's color key
    const terrainTex = createPaintedTerrainTexture(p);
    const cliffTex = createCliffLayerTexture(p);
    const roadTexPair = createCobbledRoadTextures(p);
    const stoneTex = createStoneBlockTexture(p.ruinStone);
    const woodTex = createWoodGrainTexture(0x5b402d);
    const glowTex = createGlowSpriteTexture();

    this.disposableTextures.push(
      terrainTex,
      cliffTex,
      roadTexPair.map,
      roadTexPair.roughnessMap,
      stoneTex,
      woodTex,
      glowTex
    );

    const terrainMat = createCelMaterial({
      color: 0xffffff,
      map: terrainTex,
      shadowTint: p.rockDark,
    });
    const cliffMat = createCelMaterial({
      color: 0xffffff,
      map: cliffTex,
      shadowTint: 0x0b101b,
    });
    const stoneMat = createCelMaterial({
      color: 0xffffff,
      map: stoneTex,
      shadowTint: p.rockDark,
    });
    const darkStoneMat = createCelMaterial({
      color: p.rockMid,
      map: stoneTex,
      shadowTint: 0x0a0e18,
    });
    const woodMat = createCelMaterial({
      color: 0xffffff,
      map: woodTex,
      shadowTint: 0x161218,
    });
    const bannerMat = createCelMaterial({
      color: p.bannerColor,
      side: THREE.DoubleSide,
      shadowTint: 0x14101d,
    });
    const boneMat = createCelMaterial({
      color: 0xc4ccd6,
      shadowTint: 0x1a2538,
    });
    const roadMat = createCelMaterial({
      color: 0xffffff,
      map: roadTexPair.map,
      shadowTint: p.rockDark,
    });

    // Wet reflective puddles ONLY (strictly matte everywhere else)
    this.puddleMaterial = new THREE.MeshStandardMaterial({
      color: p.streamColor,
      emissive: new THREE.Color(p.beaconTint),
      emissiveIntensity: 0.06,
      roughness: 0.1,
      metalness: 0.35,
      transparent: true,
      opacity: 0.62,
    });

    this.disposableMats.push(
      terrainMat,
      cliffMat,
      stoneMat,
      darkStoneMat,
      woodMat,
      bannerMat,
      boneMat,
      roadMat,
      this.puddleMaterial
    );

    // 1. Floating Diorama Slab built as a 4x3 grid of beveled rock chunks so crumble looks awesome!
    const cols = 4;
    const rows = 3;
    const totalW = level.slabHalfW * 2;
    const totalD = level.slabHalfD * 2;
    const cellW = totalW / cols;
    const cellD = totalD / rows;

    for (let gx = 0; gx < cols; gx++) {
      for (let gz = 0; gz < rows; gz++) {
        const cx = -level.slabHalfW + (gx + 0.5) * cellW;
        const cz = -level.slabHalfD + (gz + 0.5) * cellD;
        const chunk = new THREE.Group();
        chunk.position.set(cx, 0, cz);

        // Top earth cap
        const topGeo = new THREE.BoxGeometry(cellW + 0.04, 0.38, cellD + 0.04);
        const topMesh = new THREE.Mesh(topGeo, terrainMat);
        topMesh.position.y = -0.19;
        topMesh.receiveShadow = true;
        topMesh.castShadow = false;
        chunk.add(topMesh);
        this.terrainPickMeshes.push(topMesh);
        this.disposableGeos.push(topGeo);

        // Stratified rocky underbelly tapering inward like a carved miniature base
        const rockGeo = new THREE.BoxGeometry(cellW * 0.97, 2.35, cellD * 0.97);
        const rockMesh = new THREE.Mesh(rockGeo, cliffMat);
        rockMesh.position.y = -1.55;
        rockMesh.receiveShadow = true;
        chunk.add(rockMesh);
        this.disposableGeos.push(rockGeo);

        // Tapered lower spire keel on outer edges
        const keelGeo = new THREE.ConeGeometry(Math.min(cellW, cellD) * 0.55, 1.9, 5);
        const keelMesh = new THREE.Mesh(keelGeo, cliffMat);
        keelMesh.rotation.x = Math.PI;
        keelMesh.rotation.y = (gx * 3 + gz) * 0.7;
        keelMesh.position.y = -3.45;
        chunk.add(keelMesh);
        this.disposableGeos.push(keelGeo);

        this.registerChunk(chunk, cx, cz);
      }
    }

    // 2. Winding Cobbled Road ribbon + wet firelight puddles
    const roadGroup = new THREE.Group();
    const roadGeo = this.buildRoadRibbonGeometry(roadSpline, level.roadWidth, 0.03);
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    roadGroup.add(roadMesh);
    this.terrainPickMeshes.push(roadMesh);
    this.disposableGeos.push(roadGeo);

    // Reflective puddles placed along road ruts
    for (const t of [0.18, 0.36, 0.52, 0.71, 0.85]) {
      const s = roadSpline.sampleAtT(t, (t % 0.2 > 0.1 ? 1 : -1) * 0.34);
      const puddleGeo = new THREE.CircleGeometry(0.46 + (t * 0.2) % 0.22, 12);
      const puddle = new THREE.Mesh(puddleGeo, this.puddleMaterial);
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.set(s.x, 0.042, s.z);
      puddle.scale.set(1.25, 0.8, 1);
      puddle.rotation.z = -s.yaw;
      roadGroup.add(puddle);
      this.disposableGeos.push(puddleGeo);
    }
    this.registerChunk(roadGroup, 0, 0);

    // 3. Moonlit Stream & Arched Stone Bridge
    const streamGroup = new THREE.Group();
    const streamGeo = this.buildRoadRibbonGeometry(streamSpline, 1.85, 0.015);
    const streamMat = new THREE.MeshStandardMaterial({
      color: p.streamColor,
      emissive: p.moonColor,
      emissiveIntensity: 0.14,
      roughness: 0.16,
      metalness: 0.3,
    });
    this.streamMesh = new THREE.Mesh(streamGeo, streamMat);
    this.streamMesh.receiveShadow = true;
    streamGroup.add(this.streamMesh);
    this.disposableGeos.push(streamGeo);
    this.disposableMats.push(streamMat);

    // Stream stone banks
    for (let i = 0; i < 24; i++) {
      const t = i / 23;
      const side = i % 2 === 0 ? 1 : -1;
      const sp = streamSpline.sampleAtT(t, side * 1.05);
      // Skip directly under road bridge
      const nearRoad = roadSpline.nearestPoint(sp.x, sp.z);
      if (nearRoad.absDist < 1.5) continue;
      const rGeo = new THREE.DodecahedronGeometry(0.28 + ((i * 7) % 5) * 0.06, 0);
      const rock = new THREE.Mesh(rGeo, darkStoneMat);
      rock.position.set(sp.x, 0.08, sp.z);
      rock.scale.set(1.2, 0.65, 1.0);
      rock.castShadow = true;
      rock.receiveShadow = true;
      streamGroup.add(rock);
      this.disposableGeos.push(rGeo);
    }
    this.registerChunk(streamGroup, 0, 0);

    // Arched Stone Bridge over the stream crossing
    const bridgePt = roadSpline.sampleAtT(level.bridgeRoadT);
    const bridgeGroup = this.buildStoneBridge(stoneMat, darkStoneMat);
    bridgeGroup.position.set(bridgePt.x, 0, bridgePt.z);
    bridgeGroup.rotation.y = bridgePt.yaw;
    this.registerChunk(bridgeGroup, bridgePt.x, bridgePt.z);

    // 4. Dark Cave Mouth at Road Start (Monsters Pour Out)
    const cavePt = roadSpline.sampleAtT(0.01);
    const caveGroup = this.buildCaveMouth(darkStoneMat, stoneMat);
    caveGroup.position.set(cavePt.x, 0, cavePt.z);
    caveGroup.rotation.y = cavePt.yaw;
    this.registerChunk(caveGroup, cavePt.x, cavePt.z);

    // 5. Ruined Keep Gate & Great Beacon at Road End
    const keepPt = roadSpline.sampleAtT(0.99);
    const keepGroup = this.buildKeepAndBeacon(stoneMat, darkStoneMat, woodMat, bannerMat, glowTex, p.beaconTint);
    keepGroup.position.set(keepPt.x, 0, keepPt.z);
    keepGroup.rotation.y = keepPt.yaw;
    this.beaconPos.set(keepPt.x + keepPt.tx * 0.5, 3.05, keepPt.z + keepPt.tz * 0.5);
    this.registerChunk(keepGroup, keepPt.x, keepPt.z);

    // 6. Raised Stone Build Pads
    const resolvedPads: BuildPadSpec[] = [];
    for (const padSpec of level.pads) {
      const near = roadSpline.nearestPoint(padSpec.x, padSpec.z);
      const pad: BuildPadSpec = {
        ...padSpec,
        defaultRally: { x: near.x, z: near.z },
      };
      resolvedPads.push(pad);

      const padGroup = new THREE.Group();
      padGroup.position.set(pad.x, 0, pad.z);

      const baseGeo = new THREE.CylinderGeometry(0.98, 1.12, 0.26, 8);
      const baseMesh = new THREE.Mesh(baseGeo, stoneMat);
      baseMesh.position.y = 0.13;
      baseMesh.castShadow = true;
      baseMesh.receiveShadow = true;
      baseMesh.userData = { padId: pad.id };
      addInkOutline(baseMesh, 0.025);
      padGroup.add(baseMesh);
      this.padPickMeshes.push(baseMesh);
      this.disposableGeos.push(baseGeo);

      const rimGeo = new THREE.RingGeometry(0.76, 0.94, 16);
      const rimMat = new THREE.MeshBasicMaterial({
        color: 0xd99b4e,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
      });
      const ringMesh = new THREE.Mesh(rimGeo, rimMat);
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.y = 0.27;
      padGroup.add(ringMesh);
      this.disposableGeos.push(rimGeo);
      this.disposableMats.push(rimMat);

      const hoverGeo = new THREE.RingGeometry(0.98, 1.16, 20);
      const hoverMat = new THREE.MeshBasicMaterial({
        color: 0xffd073,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
      });
      const hoverGlow = new THREE.Mesh(hoverGeo, hoverMat);
      hoverGlow.rotation.x = -Math.PI / 2;
      hoverGlow.position.y = 0.28;
      padGroup.add(hoverGlow);
      this.disposableGeos.push(hoverGeo);
      this.disposableMats.push(hoverMat);

      this.padVisuals.set(pad.id, { pad, group: padGroup, ringMesh, hoverGlow });
      this.registerChunk(padGroup, pad.x, pad.z);
    }

    // 7. Rich Environmental Props (Ruined walls, watchtower, palisades, dead trees, gravestones, carts, barrels, crates, bones, cobwebs, tattered banners, fences, well)
    for (const prop of level.props) {
      const propGroup = this.buildProp(prop, stoneMat, darkStoneMat, woodMat, boneMat, bannerMat, p.foliageDead);
      propGroup.position.set(prop.x, prop.y, prop.z);
      propGroup.rotation.y = prop.rotY;
      propGroup.scale.setScalar(prop.scale);
      this.registerChunk(propGroup, prop.x, prop.z);
    }

    // Hollow mist anchor points near stream & cave
    this.hollowMistPoints.push(
      new THREE.Vector3(cavePt.x, 0.15, cavePt.z),
      new THREE.Vector3(streamSpline.sampleAtT(0.25).x, 0.15, streamSpline.sampleAtT(0.25).z),
      new THREE.Vector3(streamSpline.sampleAtT(0.75).x, 0.15, streamSpline.sampleAtT(0.75).z),
      new THREE.Vector3(-4, 0.15, 2),
      new THREE.Vector3(4, 0.15, -3)
    );

    return { roadSpline, pads: resolvedPads };
  }

  private registerChunk(group: THREE.Group, x: number, z: number): void {
    this.root.add(group);
    const dist = Math.hypot(x, z);
    const angle = Math.atan2(z, x);
    this.chunks.push({
      group,
      restPos: group.position.clone(),
      restRot: group.rotation.clone(),
      fallOffset: new THREE.Vector3(Math.cos(angle) * 1.8, -16 - (dist % 4) * 2.2, Math.sin(angle) * 1.8),
      tumbleAxis: new THREE.Vector3(Math.sin(angle), 0.3, Math.cos(angle)).normalize(),
      delay: Math.min(0.45, dist * 0.028),
    });
  }

  private buildRoadRibbonGeometry(spline: RoadSpline, width: number, y: number): THREE.BufferGeometry {
    const samples = spline.samples;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const half = width * 0.5;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      positions.push(s.x - s.nx * half, y, s.z - s.nz * half);
      positions.push(s.x + s.nx * half, y, s.z + s.nz * half);
      const v = s.dist / Math.max(1, spline.totalLength);
      uvs.push(0, v);
      uvs.push(1, v);
      if (i < samples.length - 1) {
        const idx = i * 2;
        indices.push(idx, idx + 1, idx + 2);
        indices.push(idx + 1, idx + 3, idx + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private buildStoneBridge(stoneMat: THREE.Material, darkStoneMat: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    const deckGeo = new THREE.BoxGeometry(2.65, 0.24, 3.0);
    const deck = new THREE.Mesh(deckGeo, stoneMat);
    deck.position.y = 0.14;
    deck.castShadow = true;
    deck.receiveShadow = true;
    g.add(deck);
    this.disposableGeos.push(deckGeo);

    // Low arched stone parapets on left & right of road
    for (const side of [-1.22, 1.22]) {
      const wallGeo = new THREE.BoxGeometry(0.28, 0.56, 2.95);
      const wall = new THREE.Mesh(wallGeo, darkStoneMat);
      wall.position.set(side, 0.42, 0);
      wall.castShadow = true;
      wall.receiveShadow = true;
      addInkOutline(wall, 0.025);
      g.add(wall);
      this.disposableGeos.push(wallGeo);

      for (const pz of [-1.3, 1.3]) {
        const postGeo = new THREE.BoxGeometry(0.42, 0.78, 0.42);
        const post = new THREE.Mesh(postGeo, stoneMat);
        post.position.set(side, 0.52, pz);
        post.castShadow = true;
        addInkOutline(post, 0.025);
        g.add(post);
        this.disposableGeos.push(postGeo);
      }
    }
    return g;
  }

  private buildCaveMouth(darkStoneMat: THREE.Material, stoneMat: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    const blackHoleMat = new THREE.MeshBasicMaterial({ color: 0x04060b });
    this.disposableMats.push(blackHoleMat);

    // Arch pillars + rocky brow overhanging road entrance
    for (const side of [-1.25, 1.25]) {
      const pilGeo = new THREE.DodecahedronGeometry(0.95, 0);
      const pil = new THREE.Mesh(pilGeo, darkStoneMat);
      pil.position.set(side, 0.85, -0.4);
      pil.scale.set(0.85, 1.45, 1.1);
      pil.castShadow = true;
      pil.receiveShadow = true;
      addInkOutline(pil, 0.03);
      g.add(pil);
      this.disposableGeos.push(pilGeo);
    }

    const browGeo = new THREE.DodecahedronGeometry(1.55, 0);
    const brow = new THREE.Mesh(browGeo, stoneMat);
    brow.position.set(0, 1.95, -0.55);
    brow.scale.set(1.45, 0.85, 1.05);
    brow.castShadow = true;
    addInkOutline(brow, 0.03);
    g.add(brow);
    this.disposableGeos.push(browGeo);

    const abyssGeo = new THREE.PlaneGeometry(2.1, 1.8);
    const abyss = new THREE.Mesh(abyssGeo, blackHoleMat);
    abyss.position.set(0, 0.9, -0.85);
    g.add(abyss);
    this.disposableGeos.push(abyssGeo);
    return g;
  }

  private buildKeepAndBeacon(
    stoneMat: THREE.Material,
    darkStoneMat: THREE.Material,
    woodMat: THREE.Material,
    bannerMat: THREE.Material,
    glowTex: THREE.Texture,
    beaconTint: number
  ): THREE.Group {
    const g = new THREE.Group();

    // Twin gatehouse bastions framing the road
    for (const side of [-1.65, 1.65]) {
      const towerGeo = new THREE.CylinderGeometry(0.85, 1.02, 2.75, 7);
      const tower = new THREE.Mesh(towerGeo, stoneMat);
      tower.position.set(side, 1.37, 0.35);
      tower.castShadow = true;
      tower.receiveShadow = true;
      addInkOutline(tower, 0.028);
      g.add(tower);
      this.disposableGeos.push(towerGeo);

      // Crenellations
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const merlonGeo = new THREE.BoxGeometry(0.36, 0.38, 0.34);
        const merlon = new THREE.Mesh(merlonGeo, darkStoneMat);
        merlon.position.set(side + Math.cos(a) * 0.72, 2.9, 0.35 + Math.sin(a) * 0.72);
        merlon.rotation.y = -a;
        merlon.castShadow = true;
        g.add(merlon);
        this.disposableGeos.push(merlonGeo);
      }
    }

    // Archway lintel & iron portcullis teeth
    const archGeo = new THREE.BoxGeometry(2.8, 0.72, 1.15);
    const arch = new THREE.Mesh(archGeo, darkStoneMat);
    arch.position.set(0, 2.35, 0.35);
    arch.castShadow = true;
    addInkOutline(arch, 0.025);
    g.add(arch);
    this.disposableGeos.push(archGeo);

    // Heavy wooden gate doors ajar behind arch
    for (const side of [-0.6, 0.6]) {
      const doorGeo = new THREE.BoxGeometry(0.85, 1.75, 0.16);
      const door = new THREE.Mesh(doorGeo, woodMat);
      door.position.set(side * 1.15, 0.88, 0.78);
      door.rotation.y = side > 0 ? -0.45 : 0.45;
      door.castShadow = true;
      g.add(door);
      this.disposableGeos.push(doorGeo);
    }

    // Tattered keep banners
    for (const side of [-1.75, 1.75]) {
      const banGeo = new THREE.PlaneGeometry(0.45, 1.2, 2, 4);
      const ban = new THREE.Mesh(banGeo, bannerMat);
      ban.position.set(side, 1.95, -0.45);
      g.add(ban);
      this.bannerMeshes.push({ mesh: ban, phase: side });
      this.disposableGeos.push(banGeo);
    }

    // THE GREAT BEACON BRAZIER atop the gatehouse!
    const basinGeo = new THREE.CylinderGeometry(1.1, 0.55, 0.52, 8);
    const basinMat = createCelMaterial({ color: 0x2a2f3a, shadowTint: 0x0a0d14 });
    const basin = new THREE.Mesh(basinGeo, basinMat);
    basin.position.set(0, 2.95, 0.35);
    basin.castShadow = true;
    addInkOutline(basin, 0.025);
    g.add(basin);
    this.disposableGeos.push(basinGeo);
    this.disposableMats.push(basinMat);

    // Multi-layered cartoon flame tongues
    const flameColors = [beaconTint, 0xffbe55, 0xfff0aa];
    for (let i = 0; i < 5; i++) {
      const coneGeo = new THREE.ConeGeometry(0.48 - i * 0.06, 1.45 - i * 0.12, 6);
      const fMat = new THREE.MeshBasicMaterial({
        color: flameColors[i % flameColors.length],
        transparent: true,
        opacity: 0.92,
      });
      const tongue = new THREE.Mesh(coneGeo, fMat);
      const a = (i / 5) * Math.PI * 2;
      tongue.position.set(Math.cos(a) * 0.16, 3.65, 0.35 + Math.sin(a) * 0.16);
      g.add(tongue);
      this.flameTongues.push({
        mesh: tongue,
        baseScale: new THREE.Vector3(1, 1, 1),
        phase: i * 1.4,
      });
      this.disposableGeos.push(coneGeo);
      this.disposableMats.push(fMat);
    }

    const haloMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: beaconTint,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.beaconHalo = new THREE.Sprite(haloMat);
    this.beaconHalo.position.set(0, 3.65, 0.35);
    this.beaconHalo.scale.set(4.2, 4.2, 1);
    g.add(this.beaconHalo);
    this.disposableMats.push(haloMat);

    return g;
  }

  private buildProp(
    prop: PropSpec,
    stoneMat: THREE.Material,
    darkStoneMat: THREE.Material,
    woodMat: THREE.Material,
    boneMat: THREE.Material,
    bannerMat: THREE.Material,
    foliageColor: number
  ): THREE.Group {
    const g = new THREE.Group();
    const deadWoodMat = createCelMaterial({ color: foliageColor, shadowTint: 0x0e131e });
    const webMat = new THREE.MeshBasicMaterial({
      color: 0xaab7c7,
      transparent: true,
      opacity: 0.38,
      wireframe: true,
    });
    this.disposableMats.push(deadWoodMat, webMat);

    switch (prop.kind) {
      case 'watchtower': {
        const bodyGeo = new THREE.CylinderGeometry(0.75, 0.95, 2.4, 7);
        const body = new THREE.Mesh(bodyGeo, stoneMat);
        body.position.y = 1.2;
        body.castShadow = true;
        body.receiveShadow = true;
        addInkOutline(body, 0.025);
        g.add(body);
        const brokenTopGeo = new THREE.ConeGeometry(0.95, 0.85, 6);
        const brokenTop = new THREE.Mesh(brokenTopGeo, woodMat);
        brokenTop.position.set(0.15, 2.55, 0);
        brokenTop.rotation.z = -0.28;
        brokenTop.castShadow = true;
        g.add(brokenTop);
        this.disposableGeos.push(bodyGeo, brokenTopGeo);
        break;
      }
      case 'ruined_wall': {
        for (let i = 0; i < 3; i++) {
          const h = 0.85 + (i % 2) * 0.55;
          const wGeo = new THREE.BoxGeometry(0.85, h, 0.42);
          const w = new THREE.Mesh(wGeo, i === 1 ? darkStoneMat : stoneMat);
          w.position.set((i - 1) * 0.82, h * 0.5, (i % 2) * 0.08);
          w.rotation.z = (i - 1) * 0.05;
          w.castShadow = true;
          w.receiveShadow = true;
          addInkOutline(w, 0.022);
          g.add(w);
          this.disposableGeos.push(wGeo);
        }
        break;
      }
      case 'palisade': {
        for (let i = -2; i <= 2; i++) {
          const h = 1.05 + ((i + 3) % 2) * 0.25;
          const postGeo = new THREE.CylinderGeometry(0.06, 0.11, h, 5);
          const post = new THREE.Mesh(postGeo, woodMat);
          post.position.set(i * 0.28, h * 0.5, (i % 2) * 0.05);
          post.rotation.z = (i * 0.06);
          post.castShadow = true;
          addInkOutline(post, 0.018);
          g.add(post);
          this.disposableGeos.push(postGeo);
        }
        const railGeo = new THREE.BoxGeometry(1.4, 0.1, 0.08);
        const rail = new THREE.Mesh(railGeo, woodMat);
        rail.position.y = 0.52;
        g.add(rail);
        this.disposableGeos.push(railGeo);
        break;
      }
      case 'dead_tree': {
        const trunkGeo = new THREE.CylinderGeometry(0.11, 0.24, 1.9, 6);
        const trunk = new THREE.Mesh(trunkGeo, deadWoodMat);
        trunk.position.y = 0.92;
        trunk.rotation.z = 0.09;
        trunk.castShadow = true;
        addInkOutline(trunk, 0.022);
        g.add(trunk);
        this.disposableGeos.push(trunkGeo);

        for (let b = 0; b < 4; b++) {
          const bGeo = new THREE.CylinderGeometry(0.03, 0.08, 0.95, 5);
          const br = new THREE.Mesh(bGeo, deadWoodMat);
          br.position.set(Math.cos(b * 1.6) * 0.28, 1.5 + (b % 2) * 0.22, Math.sin(b * 1.6) * 0.28);
          br.rotation.z = (b % 2 === 0 ? 1 : -1) * 0.65;
          br.rotation.x = Math.sin(b) * 0.45;
          br.castShadow = true;
          addInkOutline(br, 0.016);
          g.add(br);
          this.disposableGeos.push(bGeo);
        }
        break;
      }
      case 'gravestone': {
        const slabGeo = new THREE.BoxGeometry(0.46, 0.72, 0.14);
        const slab = new THREE.Mesh(slabGeo, stoneMat);
        slab.position.y = 0.34;
        slab.rotation.z = 0.14;
        slab.castShadow = true;
        addInkOutline(slab, 0.02);
        g.add(slab);
        const capGeo = new THREE.CylinderGeometry(0.23, 0.23, 0.14, 8);
        const cap = new THREE.Mesh(capGeo, stoneMat);
        cap.rotation.x = Math.PI / 2;
        cap.position.set(-0.04, 0.69, 0);
        g.add(cap);
        this.disposableGeos.push(slabGeo, capGeo);
        break;
      }
      case 'cart': {
        const bedGeo = new THREE.BoxGeometry(1.15, 0.25, 0.72);
        const bed = new THREE.Mesh(bedGeo, woodMat);
        bed.position.y = 0.32;
        bed.rotation.z = -0.18;
        bed.castShadow = true;
        addInkOutline(bed, 0.02);
        g.add(bed);
        this.disposableGeos.push(bedGeo);
        for (const wz of [-0.42, 0.42]) {
          const wheelGeo = new THREE.TorusGeometry(0.24, 0.05, 6, 12);
          const wheel = new THREE.Mesh(wheelGeo, woodMat);
          wheel.position.set(0.1, 0.26, wz);
          wheel.castShadow = true;
          g.add(wheel);
          this.disposableGeos.push(wheelGeo);
        }
        break;
      }
      case 'barrel': {
        const barGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.5, 8);
        const bar = new THREE.Mesh(barGeo, woodMat);
        bar.position.y = 0.25;
        bar.castShadow = true;
        addInkOutline(bar, 0.018);
        g.add(bar);
        this.disposableGeos.push(barGeo);
        break;
      }
      case 'crate': {
        const boxGeo = new THREE.BoxGeometry(0.46, 0.44, 0.46);
        const box = new THREE.Mesh(boxGeo, woodMat);
        box.position.y = 0.22;
        box.castShadow = true;
        addInkOutline(box, 0.018);
        g.add(box);
        this.disposableGeos.push(boxGeo);
        break;
      }
      case 'bones': {
        const skullGeo = new THREE.SphereGeometry(0.14, 7, 6);
        const skull = new THREE.Mesh(skullGeo, boneMat);
        skull.position.set(0.12, 0.11, 0);
        g.add(skull);
        const boneGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.42, 5);
        const b1 = new THREE.Mesh(boneGeo, boneMat);
        b1.rotation.z = Math.PI / 2;
        b1.rotation.y = 0.6;
        b1.position.set(-0.1, 0.04, 0.08);
        g.add(b1);
        this.disposableGeos.push(skullGeo, boneGeo);
        break;
      }
      case 'cobweb': {
        const webGeo = new THREE.CircleGeometry(0.65, 6);
        const web = new THREE.Mesh(webGeo, webMat);
        web.position.set(0, 0.95, 0);
        web.rotation.y = 0.6;
        g.add(web);
        this.disposableGeos.push(webGeo);
        break;
      }
      case 'banner': {
        const poleGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.65, 6);
        const pole = new THREE.Mesh(poleGeo, woodMat);
        pole.position.y = 0.82;
        pole.castShadow = true;
        g.add(pole);
        const clothGeo = new THREE.PlaneGeometry(0.42, 0.85, 2, 4);
        const cloth = new THREE.Mesh(clothGeo, bannerMat);
        cloth.position.set(0.22, 1.15, 0);
        g.add(cloth);
        this.bannerMeshes.push({ mesh: cloth, phase: prop.x + prop.z });
        this.disposableGeos.push(poleGeo, clothGeo);
        break;
      }
      case 'fence': {
        for (const px of [-0.5, 0, 0.5]) {
          const pGeo = new THREE.BoxGeometry(0.09, 0.52, 0.09);
          const post = new THREE.Mesh(pGeo, woodMat);
          post.position.set(px, 0.26, 0);
          post.castShadow = true;
          g.add(post);
          this.disposableGeos.push(pGeo);
        }
        const rGeo = new THREE.BoxGeometry(1.15, 0.07, 0.06);
        const r = new THREE.Mesh(rGeo, woodMat);
        r.position.y = 0.34;
        g.add(r);
        this.disposableGeos.push(rGeo);
        break;
      }
      case 'well': {
        const ringGeo = new THREE.CylinderGeometry(0.48, 0.52, 0.55, 8);
        const ring = new THREE.Mesh(ringGeo, stoneMat);
        ring.position.y = 0.27;
        ring.castShadow = true;
        addInkOutline(ring, 0.02);
        g.add(ring);
        const roofGeo = new THREE.ConeGeometry(0.65, 0.55, 4);
        const roof = new THREE.Mesh(roofGeo, woodMat);
        roof.position.y = 1.3;
        roof.rotation.y = Math.PI / 4;
        roof.castShadow = true;
        g.add(roof);
        for (const sx of [-0.36, 0.36]) {
          const pGeo = new THREE.BoxGeometry(0.08, 0.72, 0.08);
          const p = new THREE.Mesh(pGeo, woodMat);
          p.position.set(sx, 0.78, 0);
          g.add(p);
          this.disposableGeos.push(pGeo);
        }
        this.disposableGeos.push(ringGeo, roofGeo);
        break;
      }
      case 'rock': {
        const rGeo = new THREE.DodecahedronGeometry(0.45, 0);
        const r = new THREE.Mesh(rGeo, darkStoneMat);
        r.position.y = 0.22;
        r.castShadow = true;
        addInkOutline(r, 0.02);
        g.add(r);
        this.disposableGeos.push(rGeo);
        break;
      }
    }
    return g;
  }

  update(time: number, beaconRatio: number, coldFade: number, hoveredPadId: string | null, selectedPadId: string | null): void {
    // Animate Great Beacon flame tongues
    const lifeScale = Math.max(0.05, beaconRatio) * (1 - coldFade);
    for (const f of this.flameTongues) {
      f.mesh.visible = lifeScale > 0.06;
      const flutter = 1 + Math.sin(time * 12 + f.phase) * 0.22 + Math.cos(time * 19 + f.phase) * 0.12;
      f.mesh.scale.set(0.65 + lifeScale * 0.45, lifeScale * flutter, 0.65 + lifeScale * 0.45);
      f.mesh.rotation.z = Math.sin(time * 8 + f.phase) * 0.14;
    }
    if (this.beaconHalo) {
      const mat = this.beaconHalo.material as THREE.SpriteMaterial;
      mat.opacity = 0.72 * lifeScale * (0.9 + 0.15 * Math.sin(time * 10));
      const hs = (2.2 + 2.5 * lifeScale) * (0.95 + 0.08 * Math.sin(time * 8));
      this.beaconHalo.scale.set(hs, hs, 1);
    }

    // Stream moonlight shimmer
    if (this.streamMesh) {
      const mat = this.streamMesh.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.12 + 0.06 * Math.sin(time * 2.1);
    }

    // Wet puddles catch warm firelight shimmer (fades with the beacon)
    if (this.puddleMaterial) {
      const shimmer = 0.5 + 0.5 * Math.sin(time * 5.3) * Math.cos(time * 2.7 + 1.3);
      this.puddleMaterial.emissiveIntensity = 0.04 + (0.03 + 0.05 * shimmer) * lifeScale;
    }

    // Banner flutter in night wind
    for (const b of this.bannerMeshes) {
      b.mesh.rotation.z = Math.sin(time * 3.1 + b.phase) * 0.12;
      b.mesh.rotation.x = Math.cos(time * 2.4 + b.phase) * 0.08;
    }

    // Pad hover/selected glow
    for (const [id, pv] of this.padVisuals) {
      const hoverMat = pv.hoverGlow.material as THREE.MeshBasicMaterial;
      const isSelected = id === selectedPadId;
      const isHovered = id === hoveredPadId;
      hoverMat.opacity = isSelected ? 0.92 : isHovered ? 0.68 : 0.0;
      hoverMat.color.setHex(isSelected ? 0xffdf7a : 0xffb34d);
    }
  }

  /**
   * Animates level crumble into the abyss or level rebuild rising out of the dark.
   */
  updateTransition(mode: 'none' | 'crumble' | 'build', progress: number): void {
    for (const ch of this.chunks) {
      if (mode === 'none') {
        ch.group.position.copy(ch.restPos);
        ch.group.rotation.copy(ch.restRot);
        ch.group.scale.setScalar(1);
        continue;
      }

      const localT = THREE.MathUtils.clamp((progress - ch.delay) / Math.max(0.2, 1 - ch.delay), 0, 1);
      if (mode === 'crumble') {
        const ease = localT * localT;
        ch.group.position.copy(ch.restPos).addScaledVector(ch.fallOffset, ease);
        ch.group.rotation.set(
          ch.restRot.x + ch.tumbleAxis.x * ease * 1.4,
          ch.restRot.y + ease * 0.5,
          ch.restRot.z + ch.tumbleAxis.z * ease * 1.4
        );
        ch.group.scale.setScalar(Math.max(0.01, 1 - ease * 0.45));
      } else {
        // 'build' rising out of the dark with clean settle bounce
        const inv = 1 - localT;
        const easeOut = 1 - inv * inv * inv;
        ch.group.position.set(
          ch.restPos.x,
          ch.restPos.y - (1 - easeOut) * 14,
          ch.restPos.z
        );
        ch.group.rotation.copy(ch.restRot);
        ch.group.scale.setScalar(0.35 + 0.65 * easeOut);
      }
    }
  }

  clear(): void {
    for (const ch of this.chunks) {
      this.root.remove(ch.group);
    }
    this.chunks.length = 0;
    this.padVisuals.clear();
    this.padPickMeshes.length = 0;
    this.terrainPickMeshes.length = 0;
    this.brazierPositions.length = 0;
    this.hollowMistPoints.length = 0;
    this.flameTongues.length = 0;
    this.bannerMeshes.length = 0;
    this.beaconHalo = null;
    this.streamMesh = null;

    for (const t of this.disposableTextures) t.dispose();
    for (const g of this.disposableGeos) g.dispose();
    for (const m of this.disposableMats) m.dispose();
    this.disposableTextures.length = 0;
    this.disposableGeos.length = 0;
    this.disposableMats.length = 0;
  }
}
