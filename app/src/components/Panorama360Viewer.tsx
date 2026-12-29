import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Compass,
  Expand,
  Minimize2,
  Move,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
  ArrowRight,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

export interface PanoramaHotspot {
  title: string;
  yaw: number; // 0..359 degrees
  pitch?: number; // -45..45 degrees
  targetSceneId: string;
}

export interface PanoramaScene {
  id: string;
  name: string;
  subtitle?: string;
  image: string;
  secondaryImage?: string;
  isEquirectangular?: boolean;
  hotspots?: PanoramaHotspot[];
}

interface Panorama360ViewerProps {
  scenes: PanoramaScene[];
  activeSceneId: string;
  onSelectScene: (sceneId: string) => void;
  autoRotate?: boolean;
  onAutoRotateChange?: (enabled: boolean) => void;
  onHeadingChange?: (headingDeg: number) => void;
  className?: string;
  heightClassName?: string;
}

// Pre-allocated math helpers outside the animation loop (zero per-frame GC)
const _hotspotVec = new THREE.Vector3();
const _cameraForward = new THREE.Vector3();
const _targetVec = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function getCompassLabel(deg: number): string {
  const norm = ((deg % 360) + 360) % 360;
  if (norm >= 337.5 || norm < 22.5) return 'N';
  if (norm >= 22.5 && norm < 67.5) return 'NE';
  if (norm >= 67.5 && norm < 112.5) return 'E';
  if (norm >= 112.5 && norm < 157.5) return 'SE';
  if (norm >= 157.5 && norm < 202.5) return 'S';
  if (norm >= 202.5 && norm < 247.5) return 'SW';
  if (norm >= 247.5 && norm < 292.5) return 'W';
  return 'NW';
}

function yawPitchToVector(yawDeg: number, pitchDeg: number, radius: number, out: THREE.Vector3) {
  const phi = THREE.MathUtils.degToRad(90 - pitchDeg);
  const theta = THREE.MathUtils.degToRad(yawDeg);
  out.x = radius * Math.sin(phi) * Math.cos(theta);
  out.y = radius * Math.cos(phi);
  out.z = radius * Math.sin(phi) * Math.sin(theta);
  return out;
}

function createArchitecturalFallbackTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 512);
    skyGrad.addColorStop(0, '#0f172a');
    skyGrad.addColorStop(0.42, '#1e293b');
    skyGrad.addColorStop(0.5, '#334155');
    skyGrad.addColorStop(0.58, '#1e293b');
    skyGrad.addColorStop(1, '#090d16');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, 1024, 512);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= 1024; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
    for (let y = 64; y < 512; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(1024, y);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  flipX = false
) {
  const iw = img.naturalWidth || img.width || 1200;
  const ih = img.naturalHeight || img.height || 800;
  const targetRatio = dw / dh;
  const imgRatio = iw / ih;

  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;
  if (imgRatio > targetRatio) {
    sw = ih * targetRatio;
    sx = (iw - sw) / 2;
  } else {
    sh = iw / targetRatio;
    sy = (ih - sh) / 2;
  }

  ctx.save();
  if (flipX) {
    ctx.translate(dx + dw, dy);
    ctx.scale(-1, 1);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
  } else {
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  }
  ctx.restore();
}

function buildEquirectangularTexture(
  primaryImg: HTMLImageElement,
  secondaryImg: HTMLImageElement | null,
  isEquirectangular: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const width = 2048;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const naturalRatio =
      (primaryImg.naturalWidth || 1) / Math.max(1, primaryImg.naturalHeight || 1);

    if (isEquirectangular || naturalRatio >= 1.92) {
      ctx.drawImage(primaryImg, 0, 0, width, height);
    } else {
      // Seamless 360-degree architectural sphere synthesis from listing photographs:
      // Smooth polar caps prevent pinching at zenith/nadir while mirrored/blended
      // hemispheres eliminate vertical horizon seams.
      const bandTop = Math.round(height * 0.11);
      const bandHeight = Math.round(height * 0.78);
      const halfW = width / 2;

      // Ambient base backdrop matching average architectural warmth
      const baseGrad = ctx.createLinearGradient(0, 0, 0, height);
      baseGrad.addColorStop(0, '#1e293b');
      baseGrad.addColorStop(0.22, '#334155');
      baseGrad.addColorStop(0.5, '#1e293b');
      baseGrad.addColorStop(0.8, '#0f172a');
      baseGrad.addColorStop(1, '#090d16');
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, width, height);

      // Front hemisphere (0..180 deg)
      drawCoverImage(ctx, primaryImg, 0, bandTop, halfW, bandHeight, false);

      // Opposite hemisphere (180..360 deg): cross-mirror or blend secondary view
      if (secondaryImg) {
        drawCoverImage(ctx, secondaryImg, halfW, bandTop, halfW, bandHeight, true);
        // Soft seam feathering at x=0, x=halfW, and x=width so room transitions stay smooth
        const feather = 96;
        const seamMid = ctx.createLinearGradient(halfW - feather, 0, halfW + feather, 0);
        seamMid.addColorStop(0, 'rgba(15, 23, 42, 0)');
        seamMid.addColorStop(0.5, 'rgba(15, 23, 42, 0.35)');
        seamMid.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.fillStyle = seamMid;
        ctx.fillRect(halfW - feather, bandTop, feather * 2, bandHeight);
      } else {
        drawCoverImage(ctx, primaryImg, halfW, bandTop, halfW, bandHeight, true);
      }

      // Zenith sky/ceiling smooth fade (top 18%)
      const zenithFade = ctx.createLinearGradient(0, 0, 0, bandTop + 120);
      zenithFade.addColorStop(0, 'rgba(15, 23, 42, 0.96)');
      zenithFade.addColorStop(0.55, 'rgba(30, 41, 59, 0.72)');
      zenithFade.addColorStop(1, 'rgba(30, 41, 59, 0)');
      ctx.fillStyle = zenithFade;
      ctx.fillRect(0, 0, width, bandTop + 120);

      // Nadir floor reflection smooth fade (bottom 18%)
      const nadirStart = bandTop + bandHeight - 120;
      const nadirFade = ctx.createLinearGradient(0, nadirStart, 0, height);
      nadirFade.addColorStop(0, 'rgba(9, 13, 22, 0)');
      nadirFade.addColorStop(0.5, 'rgba(9, 13, 22, 0.82)');
      nadirFade.addColorStop(1, 'rgba(9, 13, 22, 0.98)');
      ctx.fillStyle = nadirFade;
      ctx.fillRect(0, nadirStart, width, height - nadirStart);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  texture.needsUpdate = true;
  return texture;
}

function loadCorsImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load panorama image: ${url}`));
    img.src = url;
  });
}

export default function Panorama360Viewer({
  scenes,
  activeSceneId,
  onSelectScene,
  autoRotate: controlledAutoRotate,
  onAutoRotateChange,
  onHeadingChange,
  className = '',
  heightClassName = 'h-[480px] sm:h-[540px]',
}: Panorama360ViewerProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const hotspotOverlayRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [internalAutoRotate, setInternalAutoRotate] = useState(true);
  const autoRotate =
    controlledAutoRotate !== undefined ? controlledAutoRotate : internalAutoRotate;

  const [fov, setFov] = useState(72);
  const [heading, setHeading] = useState(0);
  const [pitchReadout, setPitchReadout] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoadingTexture, setIsLoadingTexture] = useState(true);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [fallbackPanX, setFallbackPanX] = useState(0);

  const activeScene = useMemo(
    () => scenes.find((s) => s.id === activeSceneId) || scenes[0],
    [scenes, activeSceneId]
  );

  // Mutable camera/interaction state in refs so React UI updates never tear down WebGL
  const stateRef = useRef({
    lon: 0,
    lat: 0,
    targetLon: 0,
    targetLat: 0,
    fov: 72,
    targetFov: 72,
    autoRotate: true,
    isDragging: false,
    pointerStartX: 0,
    pointerStartY: 0,
    pointerStartLon: 0,
    pointerStartLat: 0,
    keys: new Set<string>(),
    lastReportedHeading: -1,
    lastReportedPitch: -999,
    hotspots: [] as PanoramaHotspot[],
    requestRender: () => {},
  });

  stateRef.current.autoRotate = autoRotate;
  stateRef.current.hotspots = activeScene?.hotspots || [];

  const setAutoRotateValue = (next: boolean) => {
    if (onAutoRotateChange) onAutoRotateChange(next);
    else setInternalAutoRotate(next);
    stateRef.current.autoRotate = next;
    stateRef.current.requestRender();
  };

  // Sync external FOV slider/buttons into targetFov
  const updateZoomFov = (nextFov: number) => {
    const clamped = THREE.MathUtils.clamp(nextFov, 35, 95);
    stateRef.current.targetFov = clamped;
    setFov(clamped);
    stateRef.current.requestRender();
  };

  const resetView = () => {
    stateRef.current.targetLon = 0;
    stateRef.current.targetLat = 0;
    stateRef.current.targetFov = 72;
    setFov(72);
    stateRef.current.requestRender();
  };

  const toggleFullscreen = async () => {
    const el = rootRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial in restricted iframes
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Keyboard shortcuts (H to toggle dock, R to reset, F fullscreen)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (e.key === 'h' || e.key === 'H') {
        setControlsCollapsed((prev) => !prev);
      } else if (e.key === 'r' || e.key === 'R') {
        resetView();
      } else if (e.key === '+' || e.key === '=') {
        updateZoomFov(stateRef.current.targetFov - 8);
      } else if (e.key === '-' || e.key === '_') {
        updateZoomFov(stateRef.current.targetFov + 8);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // References for texture swapping without recreating WebGLRenderer
  const threeObjectsRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    sphereMesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
    fallbackTexture: THREE.CanvasTexture;
    activeTexture: THREE.Texture | null;
    maxAnisotropy: number;
  } | null>(null);

  // Initialize Three.js WebGL sphere viewer once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const isSoftwareGl = detectSoftwareWebGL();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);
    renderer.setSize(width, height);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090d16);

    const camera = new THREE.PerspectiveCamera(72, width / height, 0.1, 1100);
    camera.position.set(0, 0, 0);

    // Inverted sphere for interior 360-degree equirectangular projection
    const geometry = new THREE.SphereGeometry(500, 64, 48);
    geometry.scale(-1, 1, 1);

    const fallbackTexture = createArchitecturalFallbackTexture();
    const material = new THREE.MeshBasicMaterial({
      map: fallbackTexture,
      toneMapped: true,
    });
    const sphereMesh = new THREE.Mesh(geometry, material);
    scene.add(sphereMesh);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    threeObjectsRef.current = {
      renderer,
      scene,
      camera,
      sphereMesh,
      fallbackTexture,
      activeTexture: null,
      maxAnisotropy,
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    let disposed = false;
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();

    function projectHotspots() {
      const containerW = container?.clientWidth || width;
      const containerH = container?.clientHeight || height;
      camera.getWorldDirection(_cameraForward);

      const hotspots = stateRef.current.hotspots;
      hotspots.forEach((hotspot, idx) => {
        const el = hotspotOverlayRefs.current[idx];
        if (!el) return;

        yawPitchToVector(hotspot.yaw, hotspot.pitch ?? -3, 120, _hotspotVec);
        const dot = _hotspotVec.dot(_cameraForward);
        if (dot <= 0.15) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          return;
        }

        _hotspotVec.project(camera);
        if (_hotspotVec.z > 1) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          return;
        }

        const screenX = ((_hotspotVec.x + 1) / 2) * containerW;
        const screenY = ((-_hotspotVec.y + 1) / 2) * containerH;
        const margin = 24;
        const inView =
          screenX >= margin &&
          screenX <= containerW - margin &&
          screenY >= margin &&
          screenY <= containerH - margin;

        el.style.transform = `translate3d(${screenX.toFixed(1)}px, ${screenY.toFixed(1)}px, 0) translate(-50%, -50%)`;
        el.style.opacity = inView ? '1' : '0';
        el.style.pointerEvents = inView ? 'auto' : 'none';
      });
    }

    function updateCameraAndHUD(dt: number) {
      const s = stateRef.current;

      if (s.autoRotate && !s.isDragging && !prefersReducedMotion && !isSoftwareGl) {
        s.targetLon += dt * 7.5;
      }

      if (s.keys.has('ArrowLeft') || s.keys.has('KeyA')) s.targetLon -= dt * 55;
      if (s.keys.has('ArrowRight') || s.keys.has('KeyD')) s.targetLon += dt * 55;
      if (s.keys.has('ArrowUp') || s.keys.has('KeyW')) s.targetLat += dt * 40;
      if (s.keys.has('ArrowDown') || s.keys.has('KeyS')) s.targetLat -= dt * 40;

      s.targetLat = THREE.MathUtils.clamp(s.targetLat, -80, 80);
      s.targetFov = THREE.MathUtils.clamp(s.targetFov, 35, 95);

      if (isSoftwareGl || prefersReducedMotion) {
        s.lon = s.targetLon;
        s.lat = s.targetLat;
        s.fov = s.targetFov;
      } else {
        s.lon = THREE.MathUtils.damp(s.lon, s.targetLon, 10, dt);
        s.lat = THREE.MathUtils.damp(s.lat, s.targetLat, 10, dt);
        s.fov = THREE.MathUtils.damp(s.fov, s.targetFov, 10, dt);
      }

      if (Math.abs(camera.fov - s.fov) > 0.02) {
        camera.fov = s.fov;
        camera.updateProjectionMatrix();
      }

      yawPitchToVector(s.lon, s.lat, 500, _targetVec);
      camera.lookAt(_targetVec);

      projectHotspots();

      const normHeading = Math.round(((s.lon % 360) + 360) % 360);
      const roundedPitch = Math.round(s.lat);
      if (normHeading !== s.lastReportedHeading) {
        s.lastReportedHeading = normHeading;
        setHeading(normHeading);
        onHeadingChange?.(normHeading);
      }
      if (roundedPitch !== s.lastReportedPitch) {
        s.lastReportedPitch = roundedPitch;
        setPitchReadout(roundedPitch);
      }
    }

    function afterDraw(cb: () => void) {
      if (disposed) return;
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (status === gl.UNSIGNALED) {
              frameId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              frameId = window.setTimeout(cb, 80);
            }
          };
          frameId = window.setTimeout(poll, 5);
          return;
        }
      } catch {
        // Fallback delay if sync unavailable
      }
      frameId = window.setTimeout(cb, 80);
    }

    function hasActiveMotion(): boolean {
      const s = stateRef.current;
      return (
        s.isDragging ||
        s.keys.size > 0 ||
        (s.autoRotate && !prefersReducedMotion && !isSoftwareGl) ||
        Math.abs(s.lon - s.targetLon) > 0.05 ||
        Math.abs(s.lat - s.targetLat) > 0.05 ||
        Math.abs(s.fov - s.targetFov) > 0.05
      );
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        renderDirty = false;

        updateCameraAndHUD(dt);
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (disposed) return;
          if (renderDirty || hasActiveMotion()) {
            requestRender();
          }
        };

        if (isSoftwareGl) {
          afterDraw(done);
        } else {
          done();
        }
      });
    }

    stateRef.current.requestRender = requestRender;

    const resizeObserver = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 320);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    const handleNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const clamped = THREE.MathUtils.clamp(
        stateRef.current.targetFov + e.deltaY * 0.04,
        35,
        95
      );
      stateRef.current.targetFov = clamped;
      setFov(clamped);
      stateRef.current.requestRender();
    };
    container.addEventListener('wheel', handleNativeWheel, { passive: false });

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      container.removeEventListener('wheel', handleNativeWheel);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      if (threeObjectsRef.current?.activeTexture) {
        threeObjectsRef.current.activeTexture.dispose();
      }
      fallbackTexture.dispose();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      threeObjectsRef.current = null;
    };
  }, []);

  // Swap equirectangular texture smoothly whenever activeScene changes
  useEffect(() => {
    if (!activeScene) return;
    let cancelled = false;
    setIsLoadingTexture(true);

    const objs = threeObjectsRef.current;
    if (!objs) {
      setIsLoadingTexture(false);
      return;
    }

    Promise.all([
      loadCorsImage(activeScene.image),
      activeScene.secondaryImage
        ? loadCorsImage(activeScene.secondaryImage).catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([primaryImg, secondaryImg]) => {
        if (cancelled || !threeObjectsRef.current) return;
        const tex = buildEquirectangularTexture(
          primaryImg,
          secondaryImg,
          Boolean(activeScene.isEquirectangular),
          threeObjectsRef.current.maxAnisotropy
        );

        const prev = threeObjectsRef.current.activeTexture;
        threeObjectsRef.current.sphereMesh.material.map = tex;
        threeObjectsRef.current.sphereMesh.material.needsUpdate = true;
        threeObjectsRef.current.activeTexture = tex;
        if (prev) prev.dispose();

        setIsLoadingTexture(false);
        stateRef.current.requestRender();
      })
      .catch(() => {
        if (cancelled || !threeObjectsRef.current) return;
        // Graceful fallback to architectural sky-dome texture
        threeObjectsRef.current.sphereMesh.material.map =
          threeObjectsRef.current.fallbackTexture;
        threeObjectsRef.current.sphereMesh.material.needsUpdate = true;
        setIsLoadingTexture(false);
        stateRef.current.requestRender();
      });

    return () => {
      cancelled = true;
    };
  }, [activeScene?.id, activeScene?.image, activeScene?.secondaryImage]);

  // Trigger render when autoRotate turns on
  useEffect(() => {
    stateRef.current.requestRender();
  }, [autoRotate]);

  // Pointer & Wheel handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const s = stateRef.current;
    s.isDragging = true;
    s.pointerStartX = e.clientX;
    s.pointerStartY = e.clientY;
    s.pointerStartLon = s.targetLon;
    s.pointerStartLat = s.targetLat;
    setIsDragging(true);
    if (autoRotate) {
      setAutoRotateValue(false);
    }
    s.requestRender();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = stateRef.current;
    if (!s.isDragging) return;
    const sensitivity = (s.fov / 72) * 0.18;
    const dx = e.clientX - s.pointerStartX;
    const dy = e.clientY - s.pointerStartY;
    s.targetLon = s.pointerStartLon - dx * sensitivity;
    s.targetLat = THREE.MathUtils.clamp(s.pointerStartLat + dy * sensitivity, -80, 80);

    if (webglUnavailable) {
      setFallbackPanX((prev) => prev + dx * 0.15);
    }
    s.requestRender();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    stateRef.current.isDragging = false;
    setIsDragging(false);
  };

  const handleViewportKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const navKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD'];
    if (navKeys.includes(e.code) || navKeys.includes(e.key)) {
      e.preventDefault();
      stateRef.current.keys.add(navKeys.includes(e.code) ? e.code : e.key);
      if (autoRotate) setAutoRotateValue(false);
      stateRef.current.requestRender();
    }
  };

  const handleViewportKeyUp = (e: React.KeyboardEvent<HTMLDivElement>) => {
    stateRef.current.keys.delete(e.code);
    stateRef.current.keys.delete(e.key);
  };

  if (!activeScene) return null;

  const zoomPercent = Math.round(((95 - fov) / (95 - 35)) * 100);

  return (
    <div
      ref={rootRef}
      className={`relative w-full ${isFullscreen ? 'h-screen rounded-none' : `${heightClassName} rounded-[2rem]`} overflow-hidden bg-slate-950 border border-slate-800 select-none ${className}`}
    >
      {/* Dedicated WebGL Mount Container (isolated from React HUD siblings) */}
      <div
        ref={mountRef}
        tabIndex={0}
        aria-label={`360 degree panorama viewer for ${activeScene.name}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleViewportKeyDown}
        onKeyUp={handleViewportKeyUp}
        className={`w-full h-full outline-none touch-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      />

      {/* Graceful 2D Panorama Fallback if WebGL unavailable or lost */}
      {(webglUnavailable || contextLost) && (
        <div
          className="absolute inset-0 bg-slate-900 pointer-events-none"
          style={{
            backgroundImage: `url(${activeScene.image})`,
            backgroundSize: 'cover',
            backgroundPosition: `${50 + (fallbackPanX % 100)}% center`,
            backgroundRepeat: 'repeat-x',
          }}
        />
      )}

      {/* 3D-Projected Spatial Hotspot Portals */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden z-10">
        {(activeScene.hotspots || []).map((hotspot, idx) => (
          <button
            key={`${activeScene.id}-${hotspot.targetSceneId}-${idx}`}
            ref={(el) => {
              hotspotOverlayRefs.current[idx] = el;
            }}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectScene(hotspot.targetSceneId);
            }}
            style={{ opacity: 0, pointerEvents: 'none', left: 0, top: 0 }}
            className="absolute z-10 group flex items-center gap-2.5 bg-slate-950/90 hover:bg-indigo-600 text-white border border-white/25 px-3.5 py-2 rounded-xl shadow-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="w-6 h-6 rounded-lg bg-indigo-500/30 border border-indigo-300/40 flex items-center justify-center shrink-0">
              <Move className="h-3.5 w-3.5" />
            </span>
            <span className="text-xs font-semibold tracking-tight">{hotspot.title}</span>
            <ArrowRight className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          </button>
        ))}
      </div>

      {/* Top-Left Minimal Spec & Compass Header (no backdrop-blur over WebGL, no pills) */}
      <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-4 pointer-events-none z-20">
        <div className="bg-slate-950/88 border border-white/12 px-4 py-2.5 rounded-xl pointer-events-auto">
          <p className="text-xs font-bold text-white leading-tight truncate max-w-[260px] sm:max-w-md">
            {activeScene.name}
          </p>
          <p className="text-[11px] text-slate-300 mt-0.5 flex items-center gap-1.5">
            <span>360° Panorama</span>
            {activeScene.subtitle && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[180px] sm:max-w-xs">{activeScene.subtitle}</span>
              </>
            )}
          </p>
        </div>

        <div className="bg-slate-950/88 border border-white/12 px-3.5 py-2 rounded-xl flex items-center gap-2.5 text-xs text-slate-200 pointer-events-auto shrink-0">
          <Compass className="h-4 w-4 text-amber-400 shrink-0" />
          <span className="font-mono tabular-nums font-bold text-white">
            {heading}° {getCompassLabel(heading)}
          </span>
          <span className="text-slate-500" aria-hidden="true">|</span>
          <span className="font-mono tabular-nums text-slate-300 hidden sm:inline">
            Pitch {pitchReadout > 0 ? `+${pitchReadout}` : pitchReadout}°
          </span>
        </div>
      </div>

      {/* Subtle Loading Veil while Texture Initializes */}
      {isLoadingTexture && (
        <div className="absolute inset-0 bg-slate-950/60 flex items-center justify-center z-20 pointer-events-none">
          <div className="bg-slate-950/95 border border-white/15 px-5 py-3 rounded-xl text-xs font-semibold text-slate-200 flex items-center gap-2.5">
            <SlidersHorizontal className="h-4 w-4 text-indigo-400 animate-spin" />
            <span>Projecting 360° Sphere...</span>
          </div>
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[min(920px,calc(100%-2rem))] z-20 flex flex-col items-center pointer-events-none">
        <button
          type="button"
          onClick={() => setControlsCollapsed((prev) => !prev)}
          className="pointer-events-auto mb-1.5 px-3 py-1 rounded-t-lg bg-slate-950/90 border border-b-0 border-white/15 text-[11px] font-semibold text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          {controlsCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              Show Controls
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              Hide Controls
            </>
          )}
        </button>

        {!controlsCollapsed && (
          <div className="pointer-events-auto w-full bg-slate-950/90 border border-white/15 rounded-2xl px-3.5 py-2.5 shadow-2xl flex flex-wrap items-center justify-between gap-3">
            {/* Room / Space Selector Tabs */}
            <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-white/10 overflow-x-auto max-w-full">
              {scenes.map((scene) => {
                const isActive = scene.id === activeScene.id;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => onSelectScene(scene.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-300 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {scene.name}
                  </button>
                );
              })}
            </div>

            {/* Camera & Zoom Controls */}
            <div className="flex items-center gap-2 shrink-0 ml-auto">
              <button
                type="button"
                onClick={() => setAutoRotateValue(!autoRotate)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  autoRotate
                    ? 'bg-indigo-600 border-indigo-500 text-white'
                    : 'bg-slate-900 border-white/10 text-slate-300 hover:text-white'
                }`}
                title="Toggle Auto-Orbit"
              >
                {autoRotate ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>Auto-Orbit</span>
              </button>

              <div className="hidden sm:flex items-center gap-1.5 bg-slate-900 border border-white/10 px-2.5 py-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => updateZoomFov(fov + 8)}
                  disabled={fov >= 95}
                  className="p-1 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <input
                  type="range"
                  min={35}
                  max={95}
                  value={Math.round(95 + 35 - fov)}
                  onChange={(e) => updateZoomFov(95 + 35 - Number(e.target.value))}
                  aria-label="Optical zoom"
                  className="w-16 accent-indigo-500 h-1 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => updateZoomFov(fov - 8)}
                  disabled={fov <= 35}
                  className="p-1 text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <span className="text-[11px] font-mono tabular-nums text-slate-300 w-9 text-right">
                  {zoomPercent}%
                </span>
              </div>

              <button
                type="button"
                onClick={resetView}
                className="p-2 rounded-xl bg-slate-900 border border-white/10 text-slate-300 hover:text-white transition-colors cursor-pointer"
                title="Reset View (R)"
                aria-label="Reset panorama camera view"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="p-2 rounded-xl bg-slate-900 border border-white/10 text-slate-300 hover:text-white transition-colors cursor-pointer"
                title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Expand className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
