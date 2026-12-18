import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createProceduralTextures } from './textures';
import { createMontessoriSceneAssets } from './models';

export type SceneMode = 'hero' | 'ambient';
export type CameraPreset = 'sculpture' | 'orbit';
export type LightingMood = 'morning' | 'golden';

interface MontessoriSceneCanvasProps {
  mode: SceneMode;
  cameraPreset?: CameraPreset;
  lightingMood?: LightingMood;
  isPaused?: boolean;
  className?: string;
}

// Pre-allocated scratch helpers (zero GC inside animation loop)
const _scratchObj = new THREE.Object3D();
const _scratchColor = new THREE.Color();
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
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

export function MontessoriSceneCanvas({
  mode,
  cameraPreset = 'sculpture',
  lightingMood = 'morning',
  isPaused = false,
  className = '',
}: MontessoriSceneCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [contextLost, setContextLost] = useState(false);

  const propsRef = useRef({
    mode,
    cameraPreset,
    lightingMood,
    isPaused,
    transitionActive: false,
  });

  useEffect(() => {
    const prevPreset = propsRef.current.cameraPreset;
    const prevMode = propsRef.current.mode;
    propsRef.current.mode = mode;
    propsRef.current.cameraPreset = cameraPreset;
    propsRef.current.lightingMood = lightingMood;
    propsRef.current.isPaused = isPaused;
    if (prevPreset !== cameraPreset || prevMode !== mode) {
      propsRef.current.transitionActive = true;
    }
  }, [mode, cameraPreset, lightingMood, isPaused]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0e4d8b, mode === 'ambient' ? 0.065 : 0.03);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 80);
    if (mode === 'hero') {
      camera.position.set(2.4, 2.35, 7.6);
    } else {
      camera.position.set(0.8, 2.8, 9.2);
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.05;
    controls.enablePan = false;
    controls.minDistance = 4.5;
    controls.maxDistance = 12.5;
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.enabled = mode === 'hero';
    controls.target.set(mode === 'hero' ? -1.4 : 0, 1.35, 0);

    controls.addEventListener('start', () => {
      propsRef.current.transitionActive = false;
    });

    // 3-Point Warm/Cool Studio Lighting Rig on Ocean Blue & Emerald Stage
    const hemiLight = new THREE.HemisphereLight(0xb3e5fc, 0x0b4f6c, 1.05);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffe8c2, 1.9);
    keyLight.position.set(5.5, 8.5, 6.0);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 25;
    keyLight.shadow.camera.left = -7;
    keyLight.shadow.camera.right = 7;
    keyLight.shadow.camera.top = 7;
    keyLight.shadow.camera.bottom = -7;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x26a69a, 1.05);
    rimLight.position.set(-6, 4.5, -5.5);
    scene.add(rimLight);

    // Subtle Shadow Plane to receive real cast shadows
    const floorGeo = new THREE.PlaneGeometry(36, 36);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.28 });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures = createProceduralTextures(maxAniso);
    const assets = createMontessoriSceneAssets(textures);
    scene.add(assets.rootGroup);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Subtle pointer parallax
    const pointer = { x: 0, y: 0 };
    const onPointerMove = (e: PointerEvent) => {
      pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let elapsedSim = 0;
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const cfg = propsRef.current;
      const isAmbient = cfg.mode === 'ambient';

      if (!cfg.isPaused) {
        elapsedSim += dt * (isAmbient ? 0.55 : 1.0);
      }

      // Smoothly update mood lighting & fog
      const targetKeyColor = cfg.lightingMood === 'golden' ? 0xffd79b : 0xfff1d6;
      const targetKeyIntensity = cfg.lightingMood === 'golden' ? 1.95 : 1.65;
      keyLight.color.lerp(_scratchColor.setHex(targetKeyColor), 0.04);
      keyLight.intensity = THREE.MathUtils.damp(keyLight.intensity, targetKeyIntensity, 4, dt);

      // Gentle breathing animation on the Rainbow Arch layers
      for (let i = 0; i < assets.archLayers.length; i += 1) {
        const layer = assets.archLayers[i];
        const baseY = (layer.userData.baseY as number) || 0.35;
        const lift = Math.sin(elapsedSim * 1.1 - i * 0.32) * (isAmbient ? 0.015 : 0.032);
        layer.position.y = baseY + Math.max(0, lift);
      }

      // Subtle sculpture turn + pointer parallax
      const targetSculptRotY = isAmbient
        ? Math.sin(elapsedSim * 0.25) * 0.14
        : pointer.x * 0.12 + Math.sin(elapsedSim * 0.35) * 0.08;
      assets.rainbowSculpture.rotation.y = THREE.MathUtils.damp(
        assets.rainbowSculpture.rotation.y,
        targetSculptRotY,
        4,
        dt
      );

      // Floating composite blocks kinematics
      for (let i = 0; i < assets.floatingBlocks.length; i += 1) {
        const b = assets.floatingBlocks[i];
        const bob = Math.sin(elapsedSim * b.floatSpeed + b.phase) * b.floatAmp;
        b.group.position.y = b.basePosition.y + bob;
        b.group.rotation.y = b.baseRotation.y + elapsedSim * b.rotSpeedY;
        b.group.rotation.x = b.baseRotation.x + Math.sin(elapsedSim * 0.6 + b.phase) * 0.12;
      }

      // Instanced beads gentle orbit
      const motesCount = assets.motesInstanced.count;
      for (let i = 0; i < motesCount; i += 1) {
        const bx = assets.moteBasePositions[i * 3];
        const by = assets.moteBasePositions[i * 3 + 1];
        const bz = assets.moteBasePositions[i * 3 + 2];
        const drift = Math.sin(elapsedSim * 0.8 + i * 0.7) * 0.16;
        _scratchObj.position.set(bx, by + drift, bz);
        _scratchObj.scale.setScalar(0.75 + ((i * 7) % 5) * 0.13);
        _scratchObj.updateMatrix();
        assets.motesInstanced.setMatrixAt(i, _scratchObj.matrix);
      }
      assets.motesInstanced.instanceMatrix.needsUpdate = true;

      // Smooth damped camera preset transitions (canceled if user drags OrbitControls)
      controls.enabled = !isAmbient;
      if (isAmbient) {
        _targetCamPos.set(0.8 + pointer.x * 0.45, 2.85 - pointer.y * 0.25, 9.4);
        _targetLookAt.set(0, 1.45, 0);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, 3, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, 3, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, 3, dt);
        controls.target.lerp(_targetLookAt, 1 - Math.exp(-4 * dt));
      } else if (cfg.transitionActive) {
        if (cfg.cameraPreset === 'orbit') {
          _targetCamPos.set(0.2, 4.9, 6.2);
          _targetLookAt.set(-1.1, 1.3, 0);
        } else {
          _targetCamPos.set(2.4, 2.35, 7.6);
          _targetLookAt.set(-1.4, 1.35, 0);
        }
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, 4.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, 4.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, 4.5, dt);
        controls.target.lerp(_targetLookAt, 1 - Math.exp(-5 * dt));

        if (camera.position.distanceTo(_targetCamPos) < 0.04) {
          cfg.transitionActive = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      assets.dispose();
      textures.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={`w-full h-full relative ${className}`}
    >
      {contextLost && (
        <div className="absolute inset-0 ocean-login-canvas pointer-events-none" />
      )}
    </div>
  );
}
