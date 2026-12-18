import * as THREE from 'three';
import type { PaperColorId, SkyTheme } from '../shared/types';

export interface WorldInputFrame {
  /** Normalized altitude target [0..1] */
  altitudeTarget: number;
  /** Lift velocity [-1..1] */
  liftVelocity: number;
  /** Steering bank [-1..+1] */
  bank: number;
  /** Smile chime charge [0..1] */
  smileCharge: number;
  /** True on frame when smile chime fires */
  chimeFired: boolean;
  /** Real heartbeat glow envelope [0..1] */
  beatGlow: number;
  /** Stable breathing rate /min (null if warming up) */
  breathingRatePerMin: number | null;
  /** True when eyes closed >= 2.2s */
  eyesResting: boolean;
}

export interface WorldCallbacks {
  onLanternLit?: (totalLit: number) => void;
  /** VSync-locked per-frame simulation hook (eliminates async setInterval beat jitter) */
  onBeforeFrame?: (dtSec: number, nowMs: number) => void;
}

interface LanternEntity {
  group: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  haloMat: THREE.MeshBasicMaterial;
  lit: boolean;
  bobPhase: number;
  baseY: number;
}

const PAPER_PALETTES: Record<PaperColorId, { main: number; keel: number; trail: number }> = {
  ivory: { main: 0xfef6ea, keel: 0xe6d3bc, trail: 0xfdf2e0 },
  sakura: { main: 0xf9d5dc, keel: 0xdca5b0, trail: 0xffe4ea },
  seafoam: { main: 0xd2efe6, keel: 0x9ecfc1, trail: 0xe2fbf3 },
  ochre: { main: 0xf5cf87, keel: 0xd1a455, trail: 0xffe5b0 },
  indigo: { main: 0x9cb3e2, keel: 0x6b82b6, trail: 0xd0dfff },
};

const SKY_THEMES: Record<
  SkyTheme,
  {
    top: number;
    topCalm: number;
    mid: number;
    horizon: number;
    sunHalo: [number, number, number];
    sunDisk: [number, number, number];
    sunY: number;
    fog: number;
    ridgeNear: number;
    ridgeFar: number;
    riverColor: number;
    riverEmissive: number;
    starOpacity: number;
    fireflyColor: number;
    sunLightColor: number;
    sunLightIntensity: number;
    hemiSky: number;
    hemiGround: number;
  }
> = {
  day: {
    top: 0x3874b4,
    topCalm: 0x2d64a3,
    mid: 0x8bb9dc,
    horizon: 0xf6e6c4,
    sunHalo: [1.0, 0.96, 0.82],
    sunDisk: [1.0, 0.99, 0.92],
    sunY: 0.24,
    fog: 0xb7cde0,
    ridgeNear: 0x7b5c58,
    ridgeFar: 0x5c5368,
    riverColor: 0x3b7294,
    riverEmissive: 0x456982,
    starOpacity: 0.0,
    fireflyColor: 0xfff6d2,
    sunLightColor: 0xfff1d6,
    sunLightIntensity: 2.2,
    hemiSky: 0xdceeff,
    hemiGround: 0x6b5852,
  },
  dusk: {
    top: 0x181834,
    topCalm: 0x10132b,
    mid: 0x563252,
    horizon: 0xea8f52,
    sunHalo: [1.0, 0.76, 0.48],
    sunDisk: [1.0, 0.94, 0.82],
    sunY: 0.14,
    fog: 0x3a263b,
    ridgeNear: 0x3b253c,
    ridgeFar: 0x291a30,
    riverColor: 0x2a1d35,
    riverEmissive: 0x4b2838,
    starOpacity: 0.65,
    fireflyColor: 0xffd27d,
    sunLightColor: 0xffb074,
    sunLightIntensity: 1.8,
    hemiSky: 0x9b7aa6,
    hemiGround: 0x2b1d2f,
  },
  night: {
    top: 0x060918,
    topCalm: 0x040714,
    mid: 0x111c3a,
    horizon: 0x2c4368,
    sunHalo: [0.68, 0.82, 1.0],
    sunDisk: [0.92, 0.96, 1.0],
    sunY: 0.20,
    fog: 0x121d33,
    ridgeNear: 0x18233b,
    ridgeFar: 0x0e1629,
    riverColor: 0x0d1930,
    riverEmissive: 0x1c3154,
    starOpacity: 0.95,
    fireflyColor: 0xa8ecff,
    sunLightColor: 0xc2dcff,
    sunLightIntensity: 1.35,
    hemiSky: 0x4b6896,
    hemiGround: 0x0d1324,
  },
};

const CANYON_SEGMENT_LENGTH = 110;
const CANYON_SEGMENTS = 4;
const FORWARD_SPEED = 16;

/**
 * Stylized Three.js dusk canyon world inspired by Alto's Odyssey & Journey.
 * 100% procedural geometry + custom atmospheric twilight sky shader.
 * Decoupled from React renders to sustain 60 FPS alongside 30 FPS SmartSpectra.
 */
export class DuskCanyonWorld {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private callbacks: WorldCallbacks;

  // Sky & theme refs
  private currentSkyTheme: SkyTheme = 'dusk';
  private currentPaperColor: PaperColorId = 'ivory';
  private skyUniforms: {
    uTopColor: { value: THREE.Color };
    uMidColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunHaloColor: { value: THREE.Color };
    uSunDiskColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
  };
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private starsMat!: THREE.PointsMaterial;
  private riverMat!: THREE.MeshStandardMaterial;
  private ridgeMatNear!: THREE.MeshLambertMaterial;
  private ridgeMatFar!: THREE.MeshLambertMaterial;
  private paperMat!: THREE.MeshStandardMaterial;
  private keelMat!: THREE.MeshStandardMaterial;
  private leftTrailMat!: THREE.LineBasicMaterial;
  private rightTrailMat!: THREE.LineBasicMaterial;

  // Origami glider parts
  private gliderRoot: THREE.Group;
  private leftWing: THREE.Mesh;
  private rightWing: THREE.Mesh;
  private gliderX = 0;
  private gliderY = 7.5;
  private gliderPitch = 0;
  private gliderRoll = 0;

  // Pre-allocated zero-GC scratch objects & trail float buffers
  private leftTrailBuf!: Float32Array;
  private rightTrailBuf!: Float32Array;
  private leftTrailLine: THREE.Line;
  private rightTrailLine: THREE.Line;
  private readonly trailLength = 46;
  private readonly scratchLeftTip = new THREE.Vector3();
  private readonly scratchRightTip = new THREE.Vector3();
  private readonly scratchTopA = new THREE.Color();
  private readonly scratchTopB = new THREE.Color();
  private readonly scratchTrailBase = new THREE.Color();
  private readonly scratchTrailGold = new THREE.Color(0xffe094);

  // World entities & shared GPU geometries/textures
  private canyonSegments: THREE.Group[] = [];
  private sharedConeNear!: THREE.ConeGeometry;
  private sharedConeFar!: THREE.ConeGeometry;
  private sharedLanternBodyGeo!: THREE.CylinderGeometry;
  private sharedLanternHaloGeo!: THREE.SphereGeometry;
  private sharedGlowTex!: THREE.CanvasTexture;
  private lanterns: LanternEntity[] = [];
  private lanternsLit = 0;
  private firefliesMat: THREE.PointsMaterial;
  private firefliesPoints: THREE.Points;
  private windParticles: THREE.Points;
  private chimeRing: THREE.Mesh;
  private chimeRingMat: THREE.MeshBasicMaterial;
  private chimeRingAge = 99;

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private smoothDt = 1 / 60;
  private clockSec = 0;
  private latestInput: WorldInputFrame = {
    altitudeTarget: 0.48,
    liftVelocity: 0,
    bank: 0,
    smileCharge: 0,
    chimeFired: false,
    beatGlow: 0,
    breathingRatePerMin: null,
    eyesResting: false,
  };
  private pendingChime = false;
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: WorldCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    // Native 1x pixel ratio with MSAA saves ~36% fragment fill-rate on 125-150% scaled laptop displays
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x3a263b, 0.0085);

    this.camera = new THREE.PerspectiveCamera(56, width / height, 0.5, 420);
    this.camera.position.set(0, 9.8, 12.5);
    this.camera.lookAt(0, 7.5, -24);

    // Lighting: warm low dusk sun + cool violet zenith hemisphere
    this.hemiLight = new THREE.HemisphereLight(0x9b7aa6, 0x2b1d2f, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffb074, 1.8);
    this.sunLight.position.set(0, 26, -120);
    this.scene.add(this.sunLight);

    const rimLight = new THREE.DirectionalLight(0xf6c99b, 0.7);
    rimLight.position.set(-14, 12, 18);
    this.scene.add(rimLight);

    // 1. Custom Atmospheric Sky Dome (Day / Dusk / Moonlit Night)
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color(0x181834) },
      uMidColor: { value: new THREE.Color(0x563252) },
      uHorizonColor: { value: new THREE.Color(0xea8f52) },
      uSunHaloColor: { value: new THREE.Color(1.0, 0.76, 0.48) },
      uSunDiskColor: { value: new THREE.Color(1.0, 0.94, 0.82) },
      uSunDir: { value: new THREE.Vector3(0, 0.14, -1).normalize() },
    };
    this.scene.add(this.createSkyDome());
    this.scene.add(this.createStarfield());

    // 2. Tranquil Canyon River
    this.scene.add(this.createRiver());

    // 3. Endless Layered Canyon Ridges (shared unit geometries + shared materials to cut 94+ GPU buffers)
    this.sharedConeNear = new THREE.ConeGeometry(1, 1, 5);
    this.sharedConeFar = new THREE.ConeGeometry(1, 1, 6);
    this.sharedLanternBodyGeo = new THREE.CylinderGeometry(0.42, 0.34, 0.92, 8, 1, false);
    this.sharedLanternHaloGeo = new THREE.SphereGeometry(0.95, 10, 10);
    this.sharedGlowTex = this.createGlowTexture();

    this.ridgeMatNear = new THREE.MeshLambertMaterial({
      color: 0x3b253c,
      flatShading: true,
    });
    this.ridgeMatFar = new THREE.MeshLambertMaterial({
      color: 0x291a30,
      flatShading: true,
    });
    for (let i = 0; i < CANYON_SEGMENTS; i++) {
      const seg = this.createCanyonSegment(i);
      seg.position.z = -i * CANYON_SEGMENT_LENGTH + 30;
      this.canyonSegments.push(seg);
      this.scene.add(seg);
    }

    // 4. Articulated Folded Origami Paper Glider
    const { root, leftWing, rightWing } = this.createOrigamiGlider();
    this.gliderRoot = root;
    this.leftWing = leftWing;
    this.rightWing = rightWing;
    this.gliderRoot.position.set(0, this.gliderY, 0);
    this.scene.add(this.gliderRoot);

    // 5. Dual Wingtip Breath Trails (zero-GC pre-allocated Float32Array buffers)
    const { line: lt, buf: lbuf, mat: lmat } = this.createTrailLine(0xfdf2e0);
    const { line: rt, buf: rbuf, mat: rmat } = this.createTrailLine(0xfdf2e0);
    this.leftTrailLine = lt;
    this.rightTrailLine = rt;
    this.leftTrailBuf = lbuf;
    this.rightTrailBuf = rbuf;
    this.leftTrailMat = lmat;
    this.rightTrailMat = rmat;
    this.scene.add(this.leftTrailLine, this.rightTrailLine);

    // 6. Expanding Golden Smile-Chime Ring
    const ringGeo = new THREE.RingGeometry(0.85, 1.0, 48);
    this.chimeRingMat = new THREE.MeshBasicMaterial({
      color: 0xffd685,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.chimeRing = new THREE.Mesh(ringGeo, this.chimeRingMat);
    this.chimeRing.rotation.x = Math.PI / 2;
    this.scene.add(this.chimeRing);

    // 7. Floating Sky Lanterns
    for (let i = 0; i < 18; i++) {
      const lantern = this.createLantern(-28 - i * 18);
      this.lanterns.push(lantern);
      this.scene.add(lantern.group);
    }

    // 8. Heartbeat-Synced Twilight Fireflies
    const { points: ff, mat: ffMat } = this.createFireflies();
    this.firefliesPoints = ff;
    this.firefliesMat = ffMat;
    this.scene.add(this.firefliesPoints);

    // 9. Flowing Wind Ribbons / Air Motes
    this.windParticles = this.createWindMotes();
    this.scene.add(this.windParticles);

    // Resize handling
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  private createSkyDome(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(340, 32, 24);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunHaloColor;
        uniform vec3 uSunDiskColor;
        uniform vec3 uSunDir;
        varying vec3 vWorldDir;
        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
          col = mix(col, uTopColor, smoothstep(0.22, 0.78, h));

          // Celestial disk (bright sun, warm dusk sun, or silver moon) + Mie halo
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float halo = pow(sunDot, 10.0) * 0.45;
          float disk = smoothstep(0.9965, 0.9985, sunDot) * 1.15;
          col += uSunHaloColor * halo + uSunDiskColor * disk;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    return new THREE.Mesh(geo, mat);
  }

  private createStarfield(): THREE.Points {
    const count = 260;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const r = 290;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi) + 15;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xfff3de,
      size: 1.5,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.starsMat = mat;
    return new THREE.Points(geo, mat);
  }

  private createRiver(): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(44, 420);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x2a1d35,
      emissive: 0x4b2838,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.55,
    });
    this.riverMat = mat;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, -1.2, -160);
    return mesh;
  }

  private createCanyonSegment(seed: number): THREE.Group {
    const group = new THREE.Group();
    // Batch all 12 near peaks + 12 far peaks into 2 InstancedMesh draw calls (cuts 96 draw calls -> 8!)
    const nearInst = new THREE.InstancedMesh(this.sharedConeNear, this.ridgeMatNear, 12);
    const farInst = new THREE.InstancedMesh(this.sharedConeFar, this.ridgeMatFar, 12);
    const dummy = new THREE.Object3D();

    let idx = 0;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const zLocal = -i * (CANYON_SEGMENT_LENGTH / 6);
        const hash = Math.sin(seed * 31.7 + i * 17.3 + side * 7.1);
        const peakH = 15 + Math.abs(hash) * 20;
        const radius = 14 + Math.abs(Math.cos(seed + i * 2.1)) * 9;

        dummy.position.set(side * (23 + Math.abs(hash) * 8), peakH * 0.42 - 2, zLocal);
        dummy.rotation.set(0, hash * Math.PI, 0);
        dummy.scale.set(radius, peakH, radius);
        dummy.updateMatrix();
        nearInst.setMatrixAt(idx, dummy.matrix);

        const farH = peakH + 14;
        const farRadius = radius * 1.4;
        dummy.position.set(side * (42 + Math.abs(hash) * 14), farH * 0.42 - 2, zLocal - 6);
        dummy.rotation.set(0, -hash * Math.PI, 0);
        dummy.scale.set(farRadius, farH, farRadius);
        dummy.updateMatrix();
        farInst.setMatrixAt(idx, dummy.matrix);

        idx++;
      }
    }
    nearInst.instanceMatrix.needsUpdate = true;
    farInst.instanceMatrix.needsUpdate = true;
    group.add(nearInst, farInst);

    return group;
  }

  private createOrigamiGlider(): { root: THREE.Group; leftWing: THREE.Mesh; rightWing: THREE.Mesh } {
    const root = new THREE.Group();

    const paperMat = new THREE.MeshStandardMaterial({
      color: 0xfef6ea,
      emissive: 0x442a1b,
      emissiveIntensity: 0.16,
      roughness: 0.55,
      metalness: 0.04,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    this.paperMat = paperMat;

    const keelMat = new THREE.MeshStandardMaterial({
      color: 0xe6d3bc,
      roughness: 0.65,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    this.keelMat = keelMat;

    // Left folded wing (hinged at x=0 so we can flex wings smoothly on inhales!)
    const leftGeo = new THREE.BufferGeometry();
    leftGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([
          // Main outer delta wing
          0.0, 0.0, -1.85,
          -1.85, 0.08, 0.85,
          -0.22, 0.04, 0.55,
          // Inner fold crease
          0.0, 0.0, -1.85,
          -0.22, 0.04, 0.55,
          0.0, -0.22, 0.45,
        ]),
        3
      )
    );
    leftGeo.computeVertexNormals();
    const leftWing = new THREE.Mesh(leftGeo, paperMat);

    // Right folded wing (mirrored)
    const rightGeo = new THREE.BufferGeometry();
    rightGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([
          0.0, 0.0, -1.85,
          0.22, 0.04, 0.55,
          1.85, 0.08, 0.85,
          0.0, 0.0, -1.85,
          0.0, -0.22, 0.45,
          0.22, 0.04, 0.55,
        ]),
        3
      )
    );
    rightGeo.computeVertexNormals();
    const rightWing = new THREE.Mesh(rightGeo, paperMat);

    // Subtle ventral origami keel
    const keelGeo = new THREE.BufferGeometry();
    keelGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([
          0.0, 0.0, -1.85,
          0.0, -0.34, 0.35,
          0.0, -0.02, 0.72,
        ]),
        3
      )
    );
    keelGeo.computeVertexNormals();
    const keel = new THREE.Mesh(keelGeo, keelMat);

    root.add(leftWing, rightWing, keel);
    return { root, leftWing, rightWing };
  }

  private createTrailLine(colorHex: number): {
    line: THREE.Line;
    buf: Float32Array;
    mat: THREE.LineBasicMaterial;
  } {
    const buf = new Float32Array(this.trailLength * 3);
    for (let i = 0; i < this.trailLength; i++) {
      buf[i * 3] = 0;
      buf[i * 3 + 1] = this.gliderY;
      buf[i * 3 + 2] = 0;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(buf, 3));
    const mat = new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.48,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    return { line, buf, mat };
  }

  setAppearance(skyTheme: SkyTheme, paperColor: PaperColorId): void {
    this.currentSkyTheme = skyTheme;
    this.currentPaperColor = paperColor;
    const t = SKY_THEMES[skyTheme];
    this.skyUniforms.uTopColor.value.setHex(t.top);
    this.skyUniforms.uMidColor.value.setHex(t.mid);
    this.skyUniforms.uHorizonColor.value.setHex(t.horizon);
    this.skyUniforms.uSunHaloColor.value.setRGB(t.sunHalo[0], t.sunHalo[1], t.sunHalo[2]);
    this.skyUniforms.uSunDiskColor.value.setRGB(t.sunDisk[0], t.sunDisk[1], t.sunDisk[2]);
    this.skyUniforms.uSunDir.value.set(0, t.sunY, -1).normalize();

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(t.fog);
    }
    this.ridgeMatNear.color.setHex(t.ridgeNear);
    this.ridgeMatFar.color.setHex(t.ridgeFar);
    this.riverMat.color.setHex(t.riverColor);
    this.riverMat.emissive.setHex(t.riverEmissive);
    this.starsMat.opacity = t.starOpacity;
    this.firefliesMat.color.setHex(t.fireflyColor);
    this.sunLight.color.setHex(t.sunLightColor);
    this.sunLight.intensity = t.sunLightIntensity;
    this.hemiLight.color.setHex(t.hemiSky);
    this.hemiLight.groundColor.setHex(t.hemiGround);

    const p = PAPER_PALETTES[paperColor];
    this.paperMat.color.setHex(p.main);
    this.keelMat.color.setHex(p.keel);
    this.leftTrailMat.color.setHex(p.trail);
    this.rightTrailMat.color.setHex(p.trail);
  }

  private createLantern(zPos: number): LanternEntity {
    const group = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x7a5748,
      emissive: 0x6b3a22,
      emissiveIntensity: 0.45,
      roughness: 0.7,
    });
    const body = new THREE.Mesh(this.sharedLanternBodyGeo, bodyMat);
    group.add(body);

    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffb85c,
      transparent: true,
      opacity: 0.08,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(this.sharedLanternHaloGeo, haloMat);
    group.add(halo);

    const xPos = (Math.random() - 0.5) * 18;
    const baseY = 4.2 + Math.random() * 8.5;
    group.position.set(xPos, baseY, zPos);

    return {
      group,
      bodyMat,
      haloMat,
      lit: false,
      bobPhase: Math.random() * Math.PI * 2,
      baseY,
    };
  }

  private createGlowTexture(): THREE.CanvasTexture {
    const size = 64;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 250, 232, 1)');
    grad.addColorStop(0.35, 'rgba(255, 214, 130, 0.72)');
    grad.addColorStop(1, 'rgba(255, 190, 90, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  private createFireflies(): { points: THREE.Points; mat: THREE.PointsMaterial } {
    const count = 140;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 30;
      positions[i * 3 + 1] = 1.0 + Math.random() * 14;
      positions[i * 3 + 2] = -Math.random() * 160;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffd27d,
      map: this.sharedGlowTex,
      size: 0.9,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    return { points: new THREE.Points(geo, mat), mat };
  }

  private createWindMotes(): THREE.Points {
    const count = 90;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 26;
      positions[i * 3 + 1] = 2 + Math.random() * 14;
      positions[i * 3 + 2] = -Math.random() * 110;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xf7e3cc,
      map: this.sharedGlowTex,
      size: 0.36,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    return new THREE.Points(geo, mat);
  }

  setInput(frame: WorldInputFrame): void {
    this.latestInput = frame;
    if (frame.chimeFired) {
      this.pendingChime = true;
    }
  }

  private activeFlight = false;
  private paused = false;
  private landingPhase = 0; // 0 = flying, >0..1 = graceful descent & touchdown on the river
  private isLanding = false;

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  setActiveFlight(active: boolean): void {
    this.activeFlight = active;
    if (active) {
      this.paused = false;
      this.isLanding = false;
      this.landingPhase = 0;
      this.lanternsLit = 0;
      this.gliderX = 0;
      this.gliderY = 7.5;
    }
  }

  /** Triggers a graceful 1.3s descent onto the river surface with a soft water ripple */
  triggerRiverLanding(): void {
    this.activeFlight = false;
    this.isLanding = true;
    this.landingPhase = 0.001;
  }

  resetToAttractFlight(): void {
    this.isLanding = false;
    this.landingPhase = 0;
    this.gliderY = 7.5;
  }

  getLanternsLit(): number {
    return this.lanternsLit;
  }

  start(): void {
    if (this.rafId !== null) return;
    this.lastFrameMs = performance.now();
    const loop = (nowMs: number) => {
      const rawDt = Math.min(0.04, Math.max(0.004, (nowMs - this.lastFrameMs) / 1000));
      this.lastFrameMs = nowMs;
      // Smooth minor Windows OS scheduler dt jitter for butter-smooth canyon motion
      this.smoothDt = this.smoothDt * 0.72 + rawDt * 0.28;
      if (!this.paused) {
        this.callbacks.onBeforeFrame?.(this.smoothDt, nowMs);
        this.step(this.smoothDt);
      }
      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  private step(dt: number): void {
    this.clockSec += dt;
    const inp = this.latestInput;

    // 1. Glider position & aerodynamic attitude:
    // If landing, descend gently onto the river surface (-0.82) and slow forward speed to a peaceful float!
    let forwardSpeed = FORWARD_SPEED;
    if (this.isLanding) {
      const prevPhase = this.landingPhase;
      this.landingPhase = Math.min(1, this.landingPhase + dt / 1.35);
      const ease = 1 - Math.pow(1 - this.landingPhase, 3);
      forwardSpeed = FORWARD_SPEED * (1 - ease * 0.92);

      // Gentle flare & descent to river surface
      this.gliderX += (0 - this.gliderX) * Math.min(1, dt * 3.5);
      this.gliderY += (-0.82 - this.gliderY) * Math.min(1, dt * 3.2);
      this.gliderRoll += (0 - this.gliderRoll) * Math.min(1, dt * 5.0);
      const flarePitch = this.landingPhase < 0.7 ? -0.06 : 0.02;
      this.gliderPitch += (flarePitch - this.gliderPitch) * Math.min(1, dt * 4.0);

      // Emit a soft water-touchdown ripple right as the origami keel meets the river
      if (prevPhase < 0.72 && this.landingPhase >= 0.72) {
        this.chimeRingAge = 0;
        this.chimeRing.position.set(this.gliderX, -1.05, 0);
      }

      this.gliderRoot.position.set(this.gliderX, this.gliderY, 0);
      this.gliderRoot.rotation.set(this.gliderPitch, 0, this.gliderRoll);
      this.leftWing.rotation.z = -0.02;
      this.rightWing.rotation.z = 0.02;
    } else {
      const targetY = inp.eyesResting ? 7.8 : 2.8 + inp.altitudeTarget * 10.6;
      const targetBank = inp.eyesResting ? 0 : inp.bank;
      const targetX = Math.max(-7.8, Math.min(7.8, targetBank * 7.8));

      // Exact framerate-independent exponential damping (1 - e^-k*dt) eliminates VSync jitter
      const dampX = 1 - Math.exp(-3.2 * dt);
      const dampY = 1 - Math.exp(-3.8 * dt);
      const dampRoll = 1 - Math.exp(-7.2 * dt);
      const dampPitch = 1 - Math.exp(-5.6 * dt);

      this.gliderX += (targetX - this.gliderX) * dampX;
      this.gliderY += (targetY - this.gliderY) * dampY;

      const lateralVel = (targetX - this.gliderX) * 0.22;
      const targetRoll = Math.max(-0.55, Math.min(0.55, -(targetBank * 0.35 + lateralVel * 0.25)));
      const targetPitch = Math.max(-0.28, Math.min(0.32, inp.liftVelocity * 0.36));
      this.gliderRoll += (targetRoll - this.gliderRoll) * dampRoll;
      this.gliderPitch += (targetPitch - this.gliderPitch) * dampPitch;

      this.gliderRoot.position.set(this.gliderX, this.gliderY, 0);
      this.gliderRoot.rotation.set(this.gliderPitch, -targetBank * 0.14, this.gliderRoll);

      const wingFlex =
        0.04 + Math.max(-0.08, Math.min(0.14, inp.liftVelocity * 0.16)) + Math.sin(this.clockSec * 2.2) * 0.015;
      this.leftWing.rotation.z = -wingFlex;
      this.rightWing.rotation.z = wingFlex;
    }

    // 2. Smooth trailing camera (framerate-independent exponential damping)
    const camDampX = 1 - Math.exp(-3.2 * dt);
    const camDampY = 1 - Math.exp(-2.8 * dt);
    this.camera.position.x += (this.gliderX * 0.45 - this.camera.position.x) * camDampX;
    this.camera.position.y += (Math.max(1.8, this.gliderY + 2.4) - this.camera.position.y) * camDampY;
    this.camera.lookAt(this.gliderX * 0.55, Math.max(0.2, this.gliderY - 0.2), -26);

    // 3. Wingtip breath-path ribbon trails (in-place zero-GC Float32Array shift)
    this.gliderRoot.updateMatrixWorld();
    this.scratchLeftTip.set(-1.75, 0.08, 0.8).applyMatrix4(this.gliderRoot.matrixWorld);
    this.scratchRightTip.set(1.75, 0.08, 0.8).applyMatrix4(this.gliderRoot.matrixWorld);
    this.updateTrail(this.leftTrailBuf, this.leftTrailLine, this.scratchLeftTip, dt, forwardSpeed);
    this.updateTrail(this.rightTrailBuf, this.rightTrailLine, this.scratchRightTip, dt, forwardSpeed);

    // 4. Scroll canyon segments endlessly
    for (const seg of this.canyonSegments) {
      seg.position.z += forwardSpeed * dt;
      if (seg.position.z > CANYON_SEGMENT_LENGTH) {
        seg.position.z -= CANYON_SEGMENT_LENGTH * CANYON_SEGMENTS;
      }
    }

    // 5. Expanding Smile Chime Ring & Lantern Ignition
    if (this.pendingChime) {
      this.pendingChime = false;
      this.chimeRingAge = 0;
      this.chimeRing.position.copy(this.gliderRoot.position);
      this.igniteNearbyLanterns(26);
    }

    if (this.chimeRingAge < 1.35) {
      this.chimeRingAge += dt;
      const p = this.chimeRingAge / 1.35;
      const s = 1 + p * 22;
      this.chimeRing.scale.set(s, s, 1);
      this.chimeRingMat.opacity = (1 - p) * 0.72;
    } else {
      this.chimeRingMat.opacity = 0;
    }

    // 6. Scroll & gently bob sky lanterns
    for (const l of this.lanterns) {
      l.group.position.z += forwardSpeed * dt;
      l.group.position.y = l.baseY + Math.sin(this.clockSec * 1.4 + l.bobPhase) * 0.45;
      if (l.lit) {
        // Lit lanterns drift gently upward like released sky lanterns
        l.baseY += dt * 1.1;
      } else if (this.activeFlight && l.group.position.distanceTo(this.gliderRoot.position) < 3.4) {
        // Flying right through a lantern also ignites it softly
        this.igniteLantern(l);
      }

      if (l.group.position.z > 18) {
        l.group.position.z -= 18 * 18;
        l.group.position.x = (Math.random() - 0.5) * 18;
        l.baseY = 4.2 + Math.random() * 8.5;
        l.lit = false;
        l.bodyMat.color.setHex(0x7a5748);
        l.bodyMat.emissive.setHex(0x6b3a22);
        l.bodyMat.emissiveIntensity = 0.45;
        l.haloMat.opacity = 0.08;
      }
    }

    // 7. Heartbeat-synced fireflies & wind motes
    const ffPulse = 0.85 + inp.beatGlow * 0.95 + Math.sin(this.clockSec * 1.6) * 0.1;
    this.firefliesMat.size = ffPulse;
    this.firefliesMat.opacity = 0.52 + inp.beatGlow * 0.45;
    this.scrollPoints(this.firefliesPoints, forwardSpeed * 0.65 * dt, 160);
    this.scrollPoints(this.windParticles, forwardSpeed * 1.65 * dt, 110);

    // 8. Calm breathing rate gently deepens sky tranquility & warms wingtip silk (zero-GC)
    const theme = SKY_THEMES[this.currentSkyTheme];
    const calmFactor =
      inp.breathingRatePerMin !== null
        ? Math.max(0, Math.min(1, (16 - inp.breathingRatePerMin) / 10))
        : 0.25;
    this.scratchTopA.setHex(theme.top);
    this.scratchTopB.setHex(theme.topCalm);
    this.skyUniforms.uTopColor.value.lerpColors(this.scratchTopA, this.scratchTopB, calmFactor);

    const silkWarmth = inp.breathingRatePerMin !== null ? calmFactor * 0.55 : 0;
    this.scratchTrailBase.setHex(PAPER_PALETTES[this.currentPaperColor].trail);
    this.leftTrailMat.color.lerpColors(this.scratchTrailBase, this.scratchTrailGold, silkWarmth);
    this.rightTrailMat.color.copy(this.leftTrailMat.color);
    this.leftTrailMat.opacity = 0.48 + silkWarmth * 0.3;
    this.rightTrailMat.opacity = this.leftTrailMat.opacity;
  }

  private igniteNearbyLanterns(radius: number): void {
    for (const l of this.lanterns) {
      if (!l.lit && l.group.position.distanceTo(this.gliderRoot.position) <= radius) {
        this.igniteLantern(l);
      }
    }
  }

  private igniteLantern(l: LanternEntity): void {
    if (l.lit) return;
    l.lit = true;
    l.bodyMat.color.setHex(0xfff1c9);
    l.bodyMat.emissive.setHex(0xffa942);
    l.bodyMat.emissiveIntensity = 1.9;
    l.haloMat.opacity = 0.42;
    this.lanternsLit++;
    this.callbacks.onLanternLit?.(this.lanternsLit);
  }

  private updateTrail(buf: Float32Array, line: THREE.Line, tip: THREE.Vector3, dt: number, speed: number): void {
    const dz = speed * dt;
    for (let i = this.trailLength - 1; i > 0; i--) {
      const dst = i * 3;
      const src = (i - 1) * 3;
      buf[dst] = buf[src];
      buf[dst + 1] = buf[src + 1];
      buf[dst + 2] = buf[src + 2] + dz;
    }
    buf[0] = tip.x;
    buf[1] = tip.y;
    buf[2] = tip.z;
    (line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  private scrollPoints(points: THREE.Points, dz: number, depth: number): void {
    const pos = points.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let i = 2; i < arr.length; i += 3) {
      let z = arr[i] + dz;
      if (z > 14) z -= depth;
      arr[i] = z;
    }
    pos.needsUpdate = true;
  }

  private handleResize(): void {
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
