import * as THREE from 'three';

/**
 * Full-screen 90s Hand-Drawn Disney Feature Post-Processing Pipeline:
 * 1. Renders scene into HalfFloat render target with WebGL2 DepthTexture.
 * 2. Pass 1 (H-TiltShift + Bokeh): depth-aware horizontal focus blur preserving sharp fighting band.
 * 3. Pass 2 (V-TiltShift + Ink Silhouettes + 90s Film Color Grade + Halation + 24fps Grain + Vignette):
 *    - Strong real tilt-shift blur toward top & bottom and outside combat depth plane
 *    - Subtle charcoal depth-discontinuity cel ink edges attenuated by blur
 *    - Cold desaturated blue-grey shadows vs warm amber/orange fire highlights
 *    - Light organic 90s animation celluloid grain & soft vignette
 */
export class PostProcessPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private sceneTarget: THREE.WebGLRenderTarget;
  private blurTempTarget: THREE.WebGLRenderTarget;
  private readonly quadScene: THREE.Scene;
  private readonly quadCamera: THREE.OrthographicCamera;
  private readonly quadMesh: THREE.Mesh;

  private readonly pass1Mat: THREE.ShaderMaterial;
  private readonly pass2Mat: THREE.ShaderMaterial;

  private width = 1280;
  private height = 720;
  private dpr = 1;

  constructor(renderer: THREE.WebGLRenderer, width: number, height: number, dpr: number) {
    this.renderer = renderer;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.dpr = Math.min(2, Math.max(1, dpr));

    const pw = Math.floor(this.width * this.dpr);
    const ph = Math.floor(this.height * this.dpr);

    const depthTexture = new THREE.DepthTexture(pw, ph, THREE.UnsignedIntType);
    depthTexture.format = THREE.DepthFormat;

    this.sceneTarget = new THREE.WebGLRenderTarget(pw, ph, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      depthBuffer: true,
      depthTexture,
    });

    this.blurTempTarget = new THREE.WebGLRenderTarget(pw, ph, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      depthBuffer: false,
    });

    const vertexShader = `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `;

    const cocFunction = `
      float getLinearDepth(sampler2D depthTex, vec2 uv, float nearP, float farP) {
        float d = texture2D(depthTex, uv).x;
        float zNdc = d * 2.0 - 1.0;
        return (2.0 * nearP * farP) / (farP + nearP - zNdc * (farP - nearP));
      }

      float computeTiltShiftCoC(sampler2D depthTex, vec2 uv, float nearP, float farP, float focusDepth, float focusY) {
        float viewZ = getLinearDepth(depthTex, uv, nearP, farP);
        // Razor-sharp horizontal band across the active fighting, blooming smoothly toward top & bottom
        float depthOffset = max(0.0, abs(viewZ - focusDepth) - 4.0) / 18.0;
        float vertOffset = abs(uv.y - focusY);
        float band = smoothstep(0.18, 0.48, vertOffset * 0.92 + depthOffset * 0.18);
        return clamp(band, 0.0, 1.0);
      }
    `;

    this.pass1Mat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.sceneTarget.texture },
        tDepth: { value: depthTexture },
        uTexelSize: { value: new THREE.Vector2(1 / pw, 1 / ph) },
        uNear: { value: 16.0 },
        uFar: { value: 140.0 },
        uFocusDepth: { value: 44.0 },
        uFocusY: { value: 0.49 },
        uBlurStrength: { value: 4.6 },
      },
      vertexShader,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform sampler2D tDepth;
        uniform vec2 uTexelSize;
        uniform float uNear;
        uniform float uFar;
        uniform float uFocusDepth;
        uniform float uFocusY;
        uniform float uBlurStrength;
        varying vec2 vUv;

        ${cocFunction}

        void main() {
          float coc = computeTiltShiftCoC(tDepth, vUv, uNear, uFar, uFocusDepth, uFocusY);
          float radius = coc * uBlurStrength;

          vec4 center = texture2D(tDiffuse, vUv);
          if (radius < 0.08) {
            gl_FragColor = vec4(center.rgb, coc);
            return;
          }

          // 9-tap weighted horizontal bokeh blur with slight firelight highlight bloom weight
          vec3 acc = vec3(0.0);
          float totalW = 0.0;
          for (int i = -4; i <= 4; i++) {
            float fi = float(i);
            float w = exp(-(fi * fi) / 7.5);
            vec2 sampleUv = clamp(vUv + vec2(fi * radius * uTexelSize.x, 0.0), vec2(0.001), vec2(0.999));
            vec3 s = texture2D(tDiffuse, sampleUv).rgb;
            float lum = dot(s, vec3(0.299, 0.587, 0.114));
            float bokehBoost = 1.0 + smoothstep(0.75, 1.4, lum) * 0.65 * coc;
            acc += s * w * bokehBoost;
            totalW += w * bokehBoost;
          }
          gl_FragColor = vec4(acc / max(totalW, 0.0001), coc);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.pass2Mat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.blurTempTarget.texture },
        tDepth: { value: depthTexture },
        uTexelSize: { value: new THREE.Vector2(1 / pw, 1 / ph) },
        uNear: { value: 16.0 },
        uFar: { value: 140.0 },
        uFocusDepth: { value: 44.0 },
        uFocusY: { value: 0.49 },
        uBlurStrength: { value: 4.6 },
        uTime: { value: 0.0 },
        uColdFade: { value: 0.0 }, // 1.0 on game over cold moonlight state
      },
      vertexShader,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform sampler2D tDepth;
        uniform vec2 uTexelSize;
        uniform float uNear;
        uniform float uFar;
        uniform float uFocusDepth;
        uniform float uFocusY;
        uniform float uBlurStrength;
        uniform float uTime;
        uniform float uColdFade;
        varying vec2 vUv;

        ${cocFunction}

        // Isotropic organic celluloid grain: irrational sin-dot hash (octave 1) mixed with a
        // smoothly interpolated, rotated lower-frequency octave (octave 2). Driven by gl_FragCoord
        // so there is no UV-scale lattice, and re-seeded per 24fps frame via an irrational offset.
        float grainHash(vec2 p) {
          return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
        }

        float grainValueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = grainHash(i);
          float b = grainHash(i + vec2(1.0, 0.0));
          float c = grainHash(i + vec2(0.0, 1.0));
          float d = grainHash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float filmGrain(vec2 fragCoord, float frameStep) {
          vec2 seed = vec2(fract(frameStep * 0.7548776662), fract(frameStep * 0.5698402909)) * 311.0;
          vec2 p = fragCoord + seed;
          float fine = grainHash(p);
          // Rotated (irrational angle) second octave at ~0.55x frequency breaks any axis alignment
          vec2 q = vec2(p.x * 0.8387 - p.y * 0.5446, p.x * 0.5446 + p.y * 0.8387) * 0.55 + seed.yx * 0.37;
          float coarse = grainValueNoise(q);
          float n = mix(fine, coarse, 0.38);
          return (n - 0.5) * 1.35;
        }

        void main() {
          vec4 centerSample = texture2D(tDiffuse, vUv);
          float coc = centerSample.a;
          float radius = coc * uBlurStrength;

          vec3 col = centerSample.rgb;
          if (radius >= 0.08) {
            vec3 acc = vec3(0.0);
            float totalW = 0.0;
            for (int i = -4; i <= 4; i++) {
              float fi = float(i);
              float w = exp(-(fi * fi) / 7.5);
              vec2 sampleUv = clamp(vUv + vec2(0.0, fi * radius * uTexelSize.y), vec2(0.001), vec2(0.999));
              vec3 s = texture2D(tDiffuse, sampleUv).rgb;
              float lum = dot(s, vec3(0.299, 0.587, 0.114));
              float bokehBoost = 1.0 + smoothstep(0.75, 1.4, lum) * 0.55 * coc;
              acc += s * w * bokehBoost;
              totalW += w * bokehBoost;
            }
            col = acc / max(totalW, 0.0001);
          }

          // Subtle hand-inked depth silhouette edge (strongest in the razor-sharp fight band)
          float d0 = getLinearDepth(tDepth, vUv, uNear, uFar);
          float dx = getLinearDepth(tDepth, vUv + vec2(uTexelSize.x * 1.4, 0.0), uNear, uFar);
          float dy = getLinearDepth(tDepth, vUv + vec2(0.0, uTexelSize.y * 1.4), uNear, uFar);
          float edge = smoothstep(0.55, 1.55, abs(d0 - dx) + abs(d0 - dy));
          float inkMask = edge * (1.0 - coc * 0.85) * 0.48;
          col = mix(col, vec3(0.035, 0.042, 0.068), inkMask);

          // Soft 90s optical halation around firelight & lightning highlights
          vec3 bloom = vec3(0.0);
          for (int i = 0; i < 4; i++) {
            float angle = float(i) * 1.570796;
            vec2 off = vec2(cos(angle), sin(angle)) * uTexelSize * 4.5;
            vec3 s = texture2D(tDiffuse, clamp(vUv + off, vec2(0.001), vec2(0.999))).rgb;
            bloom += max(s - vec3(0.82), vec3(0.0));
          }
          col += bloom * 0.16;

          // ACES-like gentle filmic rolloff (no plastic clipping)
          col = col / (col + vec3(0.85));
          col = pow(max(col, vec3(0.0)), vec3(0.95));

          // 90s animated feature color key:
          // Desaturated cool blue-greys in shadows, warm amber-orange in firelight
          float lum = dot(col, vec3(0.299, 0.587, 0.114));
          vec3 coolShadow = mix(vec3(dot(col, vec3(0.33))), col, 0.68) * vec3(0.86, 0.94, 1.12);
          vec3 warmLit = col * vec3(1.10, 1.01, 0.88);
          float fireWeight = smoothstep(0.14, 0.54, lum) * (1.0 - uColdFade);
          col = mix(coolShadow, warmLit, fireWeight);

          // Dramatic beacon-extinguished cold moonlight fade on Game Over
          if (uColdFade > 0.001) {
            vec3 moonMono = vec3(dot(col, vec3(0.28, 0.58, 0.14))) * vec3(0.72, 0.86, 1.14);
            col = mix(col, moonMono, uColdFade * 0.88);
          }

          // Subtle 90s film contrast curve
          col = smoothstep(0.0, 1.0, col) * 0.18 + col * 0.82;

          // Soft atmospheric vignette
          vec2 dCenter = (vUv - 0.5) * vec2(1.05, 1.18);
          float vig = 1.0 - dot(dCenter, dCenter) * 0.46;
          col *= clamp(vig, 0.48, 1.0);

          // Proper linear-to-sRGB output conversion after post-processing HalfFloat render target
          col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));

          // 24fps animated celluloid film grain applied in sRGB space (subtle, no dark-sky amplification)
          float frameStep = floor(uTime * 24.0);
          float grain = filmGrain(gl_FragCoord.xy, mod(frameStep, 4096.0)) * 0.022;
          col = clamp(col + vec3(grain), 0.0, 1.0);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.quadScene = new THREE.Scene();
    this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.pass1Mat);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.dpr = Math.min(2, Math.max(1, dpr));
    const pw = Math.max(1, Math.floor(this.width * this.dpr));
    const ph = Math.max(1, Math.floor(this.height * this.dpr));

    this.sceneTarget.setSize(pw, ph);
    this.blurTempTarget.setSize(pw, ph);
    this.pass1Mat.uniforms.uTexelSize.value.set(1 / pw, 1 / ph);
    this.pass2Mat.uniforms.uTexelSize.value.set(1 / pw, 1 / ph);
  }

  render(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    focusWorldPos: THREE.Vector3,
    time: number,
    coldFade: number
  ): void {
    // 1. Render 3D scene to HalfFloat target + DepthTexture
    this.renderer.setRenderTarget(this.sceneTarget);
    this.renderer.clear();
    this.renderer.render(scene, camera);

    // Compute exact view-space distance & screen-Y of the combat focus plane
    const focusCamSpace = focusWorldPos.clone().applyMatrix4(camera.matrixWorldInverse);
    const focusDepth = Math.max(camera.near + 1, -focusCamSpace.z);
    const focusNdc = focusWorldPos.clone().project(camera);
    const focusY = THREE.MathUtils.clamp(focusNdc.y * 0.5 + 0.5, 0.34, 0.62);

    this.pass1Mat.uniforms.uNear.value = camera.near;
    this.pass1Mat.uniforms.uFar.value = camera.far;
    this.pass1Mat.uniforms.uFocusDepth.value = focusDepth;
    this.pass1Mat.uniforms.uFocusY.value = focusY;

    this.pass2Mat.uniforms.uNear.value = camera.near;
    this.pass2Mat.uniforms.uFar.value = camera.far;
    this.pass2Mat.uniforms.uFocusDepth.value = focusDepth;
    this.pass2Mat.uniforms.uFocusY.value = focusY;
    this.pass2Mat.uniforms.uTime.value = time;
    this.pass2Mat.uniforms.uColdFade.value = coldFade;

    // 2. Pass 1: Horizontal Depth-Aware Tilt-Shift
    this.quadMesh.material = this.pass1Mat;
    this.renderer.setRenderTarget(this.blurTempTarget);
    this.renderer.render(this.quadScene, this.quadCamera);

    // 3. Pass 2: Vertical Tilt-Shift + Ink Outlines + 90s Film Grade -> Screen
    this.quadMesh.material = this.pass2Mat;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCamera);
  }

  dispose(): void {
    this.sceneTarget.dispose();
    this.blurTempTarget.dispose();
    this.pass1Mat.dispose();
    this.pass2Mat.dispose();
    this.quadMesh.geometry.dispose();
  }
}
