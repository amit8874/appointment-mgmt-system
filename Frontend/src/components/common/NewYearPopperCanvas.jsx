import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

const CONFETTI_COLORS = [
  0xffd700, // Festive Gold
  0xff6b6b, // Coral Rose
  0x38bdf8, // Sky Cyan
  0xa855f7, // Royal Violet
  0x34d399, // Emerald Mint
  0xfb923c, // Warm Tangerine
  0xf472b6, // Magenta Pink
  0xfef08a, // Champagne Spark
  0xe2e8f0, // Silver Foil
];

const SPARKLE_COLORS = [
  0xfff3b0,
  0xffd166,
  0x7dd3fc,
  0xf9a8d4,
  0xffffff,
  0xc4b5fd,
];

function createSparkleTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.22, 'rgba(255,248,220,0.92)');
  grad.addColorStop(0.5, 'rgba(255,215,120,0.38)');
  grad.addColorStop(1, 'rgba(255,215,120,0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Crisp 4-point star flare core
  ctx.save();
  ctx.translate(half, half);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.ellipse(0, 0, i === 0 ? half * 0.72 : 2.5, i === 0 ? 2.5 : half * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Full-viewport 3D party-popper confetti + sparkle renderer using Three.js.
 * Every trigger (`burstId > 0`) blasts bright 3D ribbons/sparkles from the popper
 * origin across the full display and rains small tumbling 3D paper confetti from
 * top to bottom until it cleanly fades and disappears.
 */
const NewYearPopperCanvas = ({ burstRequest, onIdle }) => {
  const containerRef = useRef(null);
  const engineRef = useRef(null);
  const onIdleRef = useRef(onIdle);

  useEffect(() => {
    onIdleRef.current = onIdle;
  }, [onIdle]);

  useEffect(() => {
    if (!burstRequest || !burstRequest.id) return;

    const mountEl = containerRef.current;
    if (!mountEl) return;

    const ensureEngine = () => {
      if (engineRef.current) return engineRef.current;

      const width = window.innerWidth || 1280;
      const height = window.innerHeight || 800;

      let renderer = null;
      let isFallback = false;
      try {
        renderer = new THREE.WebGLRenderer({
          alpha: true,
          antialias: true,
          powerPreference: 'high-performance',
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height);
        renderer.setClearColor(0x000000, 0);
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        renderer.domElement.style.display = 'block';
        renderer.domElement.style.pointerEvents = 'none';
      } catch {
        isFallback = true;
      }

      if (isFallback || !renderer) {
        return createFallback2D3DEngine(mountEl, onIdleRef, () => {
          engineRef.current = null;
        });
      }

      mountEl.innerHTML = '';
      mountEl.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 100);
      camera.position.set(0, 0, 12);

      const getBoundsAtZ0 = (w, h) => {
        const halfH = Math.tan((camera.fov * Math.PI) / 360) * camera.position.z;
        const halfW = halfH * (w / Math.max(h, 1));
        return { halfW, halfH };
      };

      const confettiGeometries = [
        new THREE.PlaneGeometry(0.22, 0.13), // rectangular party paper
        new THREE.PlaneGeometry(0.11, 0.34), // slender twirling streamer ribbon
        new THREE.PlaneGeometry(0.16, 0.16), // metallic confetti diamond/square
      ];

      const confettiMaterials = confettiGeometries.map(
        () =>
          new THREE.MeshBasicMaterial({
            color: 0xffffff,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 1,
            depthWrite: false,
          })
      );

      const MAX_CONFETTI = 2400;
      const perShapeCapacity = Math.ceil(MAX_CONFETTI / confettiGeometries.length);
      const instancedMeshes = confettiGeometries.map((geo, idx) => {
        const mesh = new THREE.InstancedMesh(geo, confettiMaterials[idx], perShapeCapacity);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.count = 0;
        mesh.frustumCulled = false;
        scene.add(mesh);
        return mesh;
      });

      const MAX_SPARKLES = 1200;
      const sparklePositions = new Float32Array(MAX_SPARKLES * 3);
      const sparkleColors = new Float32Array(MAX_SPARKLES * 3);
      const sparkleGeo = new THREE.BufferGeometry();
      sparkleGeo.setAttribute('position', new THREE.BufferAttribute(sparklePositions, 3));
      sparkleGeo.setAttribute('color', new THREE.BufferAttribute(sparkleColors, 3));
      sparkleGeo.setDrawRange(0, 0);

      const sparkleTexture = createSparkleTexture();
      const sparkleMat = new THREE.PointsMaterial({
        size: 0.64,
        map: sparkleTexture || undefined,
        vertexColors: true,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      });

      const sparklePoints = new THREE.Points(sparkleGeo, sparkleMat);
      sparklePoints.frustumCulled = false;
      scene.add(sparklePoints);

      const confettiParticles = [];
      const sparkleParticles = [];
      const dummy = new THREE.Object3D();
      const tempColor = new THREE.Color();
      const whiteColor = new THREE.Color(0xffffff);

      const handleResize = () => {
        const w = window.innerWidth || 1280;
        const h = window.innerHeight || 800;
        camera.aspect = w / Math.max(h, 1);
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      window.addEventListener('resize', handleResize);

      let rafId = null;
      let lastTime = performance.now();
      let destroyed = false;

      const cleanup = () => {
        if (destroyed) return;
        destroyed = true;
        if (rafId !== null) cancelAnimationFrame(rafId);
        window.removeEventListener('resize', handleResize);
        confettiGeometries.forEach((g) => g.dispose());
        confettiMaterials.forEach((m) => m.dispose());
        sparkleGeo.dispose();
        sparkleMat.dispose();
        if (sparkleTexture) sparkleTexture.dispose();
        renderer.dispose();
        if (renderer.domElement && renderer.domElement.parentNode === mountEl) {
          mountEl.removeChild(renderer.domElement);
        }
        if (engineRef.current === engine) {
          engineRef.current = null;
        }
        onIdleRef.current?.();
      };

      const spawnWave = ({ originClientX, originClientY, intense = false }) => {
        const w = window.innerWidth || 1280;
        const h = window.innerHeight || 800;
        const { halfW, halfH } = getBoundsAtZ0(w, h);

        const defaultX = originClientX ?? w * 0.88;
        const defaultY = originClientY ?? h * 0.85;
        const originX = ((defaultX / Math.max(w, 1)) * 2 - 1) * halfW;
        const originY = (1 - (defaultY / Math.max(h, 1)) * 2) * halfH;

        const nowMs = performance.now();

        // 1) Party popper upward blast jet (dense explosion from inside the popper across the whole display)
        const jetCount = intense ? 240 : 185;
        for (let i = 0; i < jetCount; i++) {
          if (confettiParticles.length >= MAX_CONFETTI) break;
          const shapeIdx = i % instancedMeshes.length;
          const targetSpreadX = (Math.random() - 0.5) * halfW * 2.35;
          const dx = targetSpreadX - originX;
          const launchZ = (Math.random() - 0.5) * 8.5;

          confettiParticles.push({
            shapeIdx,
            x: originX + (Math.random() - 0.5) * 0.55,
            y: originY + (Math.random() - 0.5) * 0.45,
            z: launchZ * 0.35,
            vx: dx * (0.9 + Math.random() * 0.72) + (Math.random() - 0.5) * 2.8,
            vy: halfH * (1.75 + Math.random() * 1.35),
            vz: launchZ * (0.6 + Math.random() * 0.8),
            gravity: 6.0 + Math.random() * 2.6,
            drag: 0.986,
            swayAmp: 0.8 + Math.random() * 1.4,
            swayFreq: 2.2 + Math.random() * 2.8,
            swayPhase: Math.random() * Math.PI * 2,
            rx: Math.random() * Math.PI * 2,
            ry: Math.random() * Math.PI * 2,
            rz: Math.random() * Math.PI * 2,
            vrx: (Math.random() - 0.5) * 12,
            vry: (Math.random() - 0.5) * 12,
            vrz: (Math.random() - 0.5) * 10,
            scale: 0.9 + Math.random() * 0.9,
            baseColor: new THREE.Color(CONFETTI_COLORS[i % CONFETTI_COLORS.length]),
            bornAt: nowMs + Math.random() * 180,
            ttl: 4800 + Math.random() * 1600,
            mode: 'jet',
          });
        }

        // 2) Full-screen top-to-bottom 3D paper confetti shower across the whole viewport
        const rainCount = intense ? 620 : 460;
        for (let i = 0; i < rainCount; i++) {
          if (confettiParticles.length >= MAX_CONFETTI) break;
          const shapeIdx = (i + 1) % instancedMeshes.length;
          const zPos = (Math.random() - 0.45) * 9.5;
          const depthWidthFactor = (camera.position.z - zPos) / camera.position.z;
          const visibleHalfW = halfW * Math.max(0.75, depthWidthFactor);
          const visibleHalfH = halfH * Math.max(0.75, depthWidthFactor);

          confettiParticles.push({
            shapeIdx,
            x: (Math.random() - 0.5) * visibleHalfW * 2.3,
            y: visibleHalfH + 0.4 + Math.random() * (visibleHalfH * 1.25),
            z: zPos,
            vx: (Math.random() - 0.5) * 1.8,
            vy: -(2.1 + Math.random() * 3.4),
            vz: (Math.random() - 0.5) * 0.9,
            gravity: 1.55 + Math.random() * 1.35,
            drag: 0.992,
            swayAmp: 0.9 + Math.random() * 1.7,
            swayFreq: 1.8 + Math.random() * 2.5,
            swayPhase: Math.random() * Math.PI * 2,
            rx: Math.random() * Math.PI * 2,
            ry: Math.random() * Math.PI * 2,
            rz: Math.random() * Math.PI * 2,
            vrx: (Math.random() - 0.5) * 9,
            vry: (Math.random() - 0.5) * 9,
            vrz: (Math.random() - 0.5) * 8,
            scale: 0.85 + Math.random() * 0.9,
            baseColor: new THREE.Color(CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)]),
            bornAt: nowMs + 80 + Math.random() * 1650,
            ttl: 4900 + Math.random() * 1900,
            mode: 'rain',
          });
        }

        // 3) 3D glowing sparkles bursting from inside popper & falling top-to-bottom across the display
        const sparkleCount = intense ? 420 : 325;
        for (let i = 0; i < sparkleCount; i++) {
          if (sparkleParticles.length >= MAX_SPARKLES) break;
          const isJet = i < sparkleCount * 0.38;
          const zPos = (Math.random() - 0.5) * 8.5;
          const depthFactor = (camera.position.z - zPos) / camera.position.z;
          const visibleHalfW = halfW * Math.max(0.8, depthFactor);
          const visibleHalfH = halfH * Math.max(0.8, depthFactor);
          const color = new THREE.Color(SPARKLE_COLORS[i % SPARKLE_COLORS.length]);

          if (isJet) {
            const targetX = (Math.random() - 0.5) * halfW * 2.25;
            sparkleParticles.push({
              x: originX + (Math.random() - 0.5) * 0.35,
              y: originY + (Math.random() - 0.5) * 0.35,
              z: zPos * 0.35,
              vx: (targetX - originX) * (0.95 + Math.random() * 0.7),
              vy: halfH * (1.7 + Math.random() * 1.25),
              vz: (Math.random() - 0.5) * 4.2,
              gravity: 5.3 + Math.random() * 2.4,
              drag: 0.985,
              baseColor: color,
              twinkleSpeed: 6 + Math.random() * 9,
              twinklePhase: Math.random() * Math.PI * 2,
              bornAt: nowMs + Math.random() * 160,
              ttl: 4100 + Math.random() * 1400,
            });
          } else {
            sparkleParticles.push({
              x: (Math.random() - 0.5) * visibleHalfW * 2.25,
              y: visibleHalfH + 0.35 + Math.random() * (visibleHalfH * 1.2),
              z: zPos,
              vx: (Math.random() - 0.5) * 1.1,
              vy: -(2.3 + Math.random() * 3.3),
              vz: (Math.random() - 0.5) * 0.75,
              gravity: 1.25 + Math.random() * 1.0,
              drag: 0.994,
              baseColor: color,
              twinkleSpeed: 5 + Math.random() * 8,
              twinklePhase: Math.random() * Math.PI * 2,
              bornAt: nowMs + 60 + Math.random() * 1600,
              ttl: 4600 + Math.random() * 1700,
            });
          }
        }
      };

      const renderLoop = (nowMs) => {
        if (destroyed) return;
        const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTime) / 1000));
        lastTime = nowMs;

        const w = window.innerWidth || 1280;
        const h = window.innerHeight || 800;
        const { halfH } = getBoundsAtZ0(w, h);
        const floorCutoff = -halfH * 1.45 - 2.0;

        const shapeCounts = instancedMeshes.map(() => 0);

        // Update 3D confetti instances
        for (let i = confettiParticles.length - 1; i >= 0; i--) {
          const p = confettiParticles[i];
          const ageMs = nowMs - p.bornAt;
          if (ageMs < 0) continue;

          if (ageMs > p.ttl || p.y < floorCutoff) {
            confettiParticles.splice(i, 1);
            continue;
          }

          const dragFactor = Math.pow(p.drag, dt * 60);
          p.vx *= dragFactor;
          p.vy = p.vy * dragFactor - p.gravity * dt;
          p.vz *= dragFactor;

          // Terminal flutter speed when falling so confetti glides nicely from top to bottom
          if (p.vy < -4.4 && p.mode === 'rain') {
            p.vy = -4.4;
          } else if (p.vy < -5.2) {
            p.vy = -5.2;
          }

          const sway = Math.sin(ageMs * 0.001 * p.swayFreq + p.swayPhase) * p.swayAmp;
          p.x += (p.vx + sway) * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;

          p.rx += p.vrx * dt;
          p.ry += p.vry * dt;
          p.rz += p.vrz * dt;

          const lifeRatio = ageMs / p.ttl;
          const fade = lifeRatio > 0.78 ? Math.max(0, 1 - (lifeRatio - 0.78) / 0.22) : 1;

          const idx = shapeCounts[p.shapeIdx];
          if (idx < perShapeCapacity) {
            dummy.position.set(p.x, p.y, p.z);
            dummy.rotation.set(p.rx, p.ry, p.rz);
            const finalScale = p.scale * (lifeRatio > 0.88 ? Math.max(0.15, fade) : 1);
            dummy.scale.set(finalScale, finalScale, finalScale);
            dummy.updateMatrix();
            instancedMeshes[p.shapeIdx].setMatrixAt(idx, dummy.matrix);

            // Simulate 3D metallic sheen depending on tilt angle
            const sheen = Math.pow(Math.abs(Math.cos(p.rx) * Math.cos(p.ry)), 3) * 0.55;
            tempColor.copy(p.baseColor).lerp(whiteColor, sheen);
            if (fade < 1) {
              tempColor.multiplyScalar(fade);
            }
            instancedMeshes[p.shapeIdx].setColorAt(idx, tempColor);
            shapeCounts[p.shapeIdx] = idx + 1;
          }
        }

        instancedMeshes.forEach((mesh, idx) => {
          mesh.count = shapeCounts[idx];
          mesh.instanceMatrix.needsUpdate = true;
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        });

        // Update 3D sparkles
        let activeSparkles = 0;
        for (let i = sparkleParticles.length - 1; i >= 0; i--) {
          const s = sparkleParticles[i];
          const ageMs = nowMs - s.bornAt;
          if (ageMs < 0) continue;

          if (ageMs > s.ttl || s.y < floorCutoff) {
            sparkleParticles.splice(i, 1);
            continue;
          }

          const dragFactor = Math.pow(s.drag, dt * 60);
          s.vx *= dragFactor;
          s.vy = s.vy * dragFactor - s.gravity * dt;
          s.vz *= dragFactor;
          if (s.vy < -4.2) s.vy = -4.2;

          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.z += s.vz * dt;

          const lifeRatio = ageMs / s.ttl;
          const fade = lifeRatio > 0.72 ? Math.max(0, 1 - (lifeRatio - 0.72) / 0.28) : 1;
          const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(ageMs * 0.001 * s.twinkleSpeed + s.twinklePhase));
          const intensity = fade * twinkle;

          if (activeSparkles < MAX_SPARKLES) {
            const pOffset = activeSparkles * 3;
            sparklePositions[pOffset] = s.x;
            sparklePositions[pOffset + 1] = s.y;
            sparklePositions[pOffset + 2] = s.z;
            sparkleColors[pOffset] = s.baseColor.r * intensity;
            sparkleColors[pOffset + 1] = s.baseColor.g * intensity;
            sparkleColors[pOffset + 2] = s.baseColor.b * intensity;
            activeSparkles++;
          }
        }

        sparkleGeo.attributes.position.needsUpdate = true;
        sparkleGeo.attributes.color.needsUpdate = true;
        sparkleGeo.setDrawRange(0, activeSparkles);

        renderer.render(scene, camera);

        if (confettiParticles.length === 0 && sparkleParticles.length === 0) {
          cleanup();
          return;
        }

        rafId = requestAnimationFrame(renderLoop);
      };

      const engine = {
        spawnWave,
        cleanup,
        start: () => {
          lastTime = performance.now();
          rafId = requestAnimationFrame(renderLoop);
        },
      };

      engineRef.current = engine;
      engine.start();
      return engine;
    };

    const engine = ensureEngine();
    engine.spawnWave({
      originClientX: burstRequest.originX,
      originClientY: burstRequest.originY,
      intense: Boolean(burstRequest.intense),
    });
  }, [burstRequest]);

  useEffect(() => {
    return () => {
      engineRef.current?.cleanup?.();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="fixed inset-0 z-[9998] pointer-events-none overflow-hidden"
    />
  );
};

// Lightweight 3D-projected HTML5 2D-canvas fallback if WebGL is disabled
function createFallback2D3DEngine(mountEl, onIdleRef, onDispose) {
  const canvas = document.createElement('canvas');
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  canvas.style.pointerEvents = 'none';
  mountEl.innerHTML = '';
  mountEl.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  const syncSize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor((window.innerWidth || 1280) * dpr);
    canvas.height = Math.floor((window.innerHeight || 800) * dpr);
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  syncSize();
  window.addEventListener('resize', syncSize);

  const particles = [];
  let rafId = null;
  let last = performance.now();
  let destroyed = false;

  const cleanup = () => {
    if (destroyed) return;
    destroyed = true;
    if (rafId !== null) cancelAnimationFrame(rafId);
    window.removeEventListener('resize', syncSize);
    if (canvas.parentNode === mountEl) mountEl.removeChild(canvas);
    onDispose?.();
    onIdleRef.current?.();
  };

  const spawnWave = ({ originClientX, originClientY, intense }) => {
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 800;
    const ox = originClientX ?? w * 0.88;
    const oy = originClientY ?? h * 0.85;
    const now = performance.now();
    const count = intense ? 650 : 480;

    for (let i = 0; i < count; i++) {
      const isJet = i < count * 0.34;
      const colorHex = CONFETTI_COLORS[i % CONFETTI_COLORS.length].toString(16).padStart(6, '0');
      particles.push({
        x: isJet ? ox : Math.random() * w,
        y: isJet ? oy : -20 - Math.random() * h * 0.45,
        z: (Math.random() - 0.5) * 400,
        vx: isJet ? (Math.random() * w - ox) * 1.15 : (Math.random() - 0.5) * 80,
        vy: isJet ? -(h * (1.2 + Math.random() * 0.7)) : 140 + Math.random() * 180,
        gravity: isJet ? 950 : 140,
        rx: Math.random() * Math.PI * 2,
        ry: Math.random() * Math.PI * 2,
        vrx: (Math.random() - 0.5) * 9,
        vry: (Math.random() - 0.5) * 8,
        size: 6 + Math.random() * 6,
        color: `#${colorHex}`,
        bornAt: now + (isJet ? Math.random() * 80 : 120 + Math.random() * 900),
        ttl: 4400 + Math.random() * 1200,
      });
    }
  };

  const tick = (now) => {
    if (destroyed || !ctx) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 800;
    ctx.clearRect(0, 0, w, h);

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      const age = now - p.bornAt;
      if (age < 0) continue;
      if (age > p.ttl || p.y > h + 60) {
        particles.splice(i, 1);
        continue;
      }

      p.vx *= 0.99;
      p.vy = Math.min(340, p.vy + p.gravity * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;

      const perspective = 600 / Math.max(200, 600 + p.z);
      const ratio = age / p.ttl;
      const alpha = ratio > 0.78 ? Math.max(0, 1 - (ratio - 0.78) / 0.22) : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.ry);
      ctx.scale(perspective, Math.cos(p.rx) * perspective);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size * 0.35, p.size, p.size * 0.7);
      ctx.restore();
    }

    if (particles.length === 0) {
      cleanup();
      return;
    }
    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);
  return { spawnWave, cleanup };
}

export default NewYearPopperCanvas;
