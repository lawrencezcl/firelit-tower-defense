import * as THREE from 'three';

let sharedGradientMap: THREE.DataTexture | null = null;

export function getSharedToonGradient(): THREE.DataTexture {
  if (!sharedGradientMap) {
    const stops = [44, 104, 174, 246];
    const data = new Uint8Array(stops.length * 4);
    for (let i = 0; i < stops.length; i++) {
      const v = stops[i];
      data[i * 4 + 0] = v;
      data[i * 4 + 1] = v;
      data[i * 4 + 2] = v;
      data[i * 4 + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, stops.length, 1, THREE.RGBAFormat);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    sharedGradientMap = tex;
  }
  return sharedGradientMap;
}

export interface CelMaterialOptions {
  color: number;
  map?: THREE.Texture;
  bumpMap?: THREE.Texture;
  bumpScale?: number;
  emissive?: number;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  shadowTint?: number;
}

/**
 * Creates a matte, hand-inked 90s Disney cel-shaded material using MeshToonMaterial
 * with a custom cool slate-blue shadow floor so shadows read painterly instead of muddy black.
 */
export function createCelMaterial(opts: CelMaterialOptions): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial({
    color: opts.color,
    gradientMap: getSharedToonGradient(),
    map: opts.map ?? null,
    bumpMap: opts.bumpMap ?? null,
    bumpScale: opts.bumpScale ?? 0.04,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1.0,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1.0,
    side: opts.side ?? THREE.FrontSide,
  });

  const tintColor = new THREE.Color(opts.shadowTint ?? 0x162238);

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uShadowTint = { value: tintColor };
    shader.fragmentShader =
      `uniform vec3 uShadowTint;\n` +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        // Inject cool slate-blue Disney colour-key shadow lift so unlit rocks & figures retain rich silhouette
        float lum = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
        float shadowMix = (1.0 - smoothstep(0.015, 0.16, lum)) * 0.42;
        outgoingLight = mix(outgoingLight, diffuseColor.rgb * (uShadowTint * 2.4 + vec3(0.18)) + uShadowTint * 0.14, shadowMix);
        #include <opaque_fragment>
        `
      );
  };
  mat.customProgramCacheKey = () => `cel_90s_${opts.shadowTint ?? 0x162238}`;
  return mat;
}

const outlineMaterials = new Map<string, THREE.ShaderMaterial>();

function getOutlineMaterial(thickness: number, inkColor: number): THREE.ShaderMaterial {
  const key = `${thickness.toFixed(4)}_${inkColor}`;
  let mat = outlineMaterials.get(key);
  if (!mat) {
    mat = new THREE.ShaderMaterial({
      uniforms: {
        uThickness: { value: thickness },
        uInkColor: { value: new THREE.Color(inkColor) },
      },
      vertexShader: `
        uniform float uThickness;
        void main() {
          vec3 displaced = position + normalize(normal) * uThickness;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uInkColor;
        void main() {
          gl_FragColor = vec4(uInkColor, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: true,
    });
    outlineMaterials.set(key, mat);
  }
  return mat;
}

/**
 * Adds a crisp inverted-hull hand-inked animation contour around a mesh.
 */
export function addInkOutline(
  mesh: THREE.Mesh,
  thickness = 0.028,
  inkColor = 0x0b0d14
): THREE.Mesh {
  const outline = new THREE.Mesh(mesh.geometry, getOutlineMaterial(thickness, inkColor));
  outline.name = `${mesh.name || 'mesh'}_ink`;
  outline.castShadow = false;
  outline.receiveShadow = false;
  outline.raycast = () => {}; // never intercept mouse/touch picking
  mesh.add(outline);
  return outline;
}
