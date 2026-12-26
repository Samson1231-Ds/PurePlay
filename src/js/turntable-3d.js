// Three.js Real-Time 3D Vinyl Turntable Replica
// Matches the white minimalist studio deck, wire sleeve stand, glowing platter rim,
// grooved vinyl with brushed aluminum weight puck, matte-black tonearm, left speaker, and rotary knob.

import * as THREE_MOD from 'three';

async function loadThree() {
  return THREE_MOD;
}

function createRoundedRectShape(w, h, r) {
  return (THREE) => {
    const s = new THREE.Shape();
    const x = -w / 2;
    const y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y);
    s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r);
    s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h);
    s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r);
    s.quadraticCurveTo(x, y, x + r, y);
    return s;
  };
}

function createGrooveTexture(THREE) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let r = 82; r < 246; r += 2.2) {
    const shade = 110 + Math.round(Math.sin(r * 1.9) * 32);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgb(${shade},${shade},${shade})`;
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function createFallbackArtTexture(THREE, title = 'VINYL', color = '#2563eb') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, color || '#1e293b');
  grad.addColorStop(1, '#09090b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = 'bold 34px Manrope, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(title || 'VINYL').slice(0, 18), 256, 266);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTurntable3D(container, { onTogglePlay } = {}) {
  if (!container) {
    return { setActive() {}, setPlaying() {}, setTrack() {}, setAccentColor() {}, destroy() {} };
  }

  let active = false;
  let playing = false;
  let destroyed = false;
  let rafId = 0;
  let lastTs = 0;
  let armAngle = 0.08;
  let targetArmAngle = 0.08;
  let accentHex = '#3b82f6';
  let pendingTrack = null;
  let sceneReady = false;

  // Three.js handles
  let THREE = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let rootGroup = null;
  let vinylGroup = null;
  let tonearmPivot = null;
  let sleeveMat = null;
  let labelMat = null;
  let ledMat = null;
  let ledLight = null;
  let knobLedMat = null;
  let ro = null;
  let currentTexUrl = '';

  const pointerTarget = { x: 0, y: 0 };
  const pointerCurrent = { x: 0, y: 0 };

  async function initScene() {
    if (sceneReady || destroyed) return;
    try {
      THREE = await loadThree();
      if (destroyed) return;

      const w = Math.max(260, container.clientWidth || 420);
      const h = Math.max(240, container.clientHeight || 380);

      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.shadowMap.enabled = false;
      renderer.domElement.className = 'ytm-turntable3d-canvas';
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      scene = new THREE.Scene();

      camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 30);
      camera.position.set(1.15, 2.95, 5.15);
      camera.lookAt(-0.1, 0.55, 0);

      // Studio lighting matching reference photos
      const hemi = new THREE.HemisphereLight(0xffffff, 0x1b1d26, 1.35);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfffcf5, 1.55);
      keyLight.position.set(2.4, 4.5, 3.2);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      keyLight.shadow.bias = -0.0008;
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.75);
      rimLight.position.set(-3.2, 2.5, -1.8);
      scene.add(rimLight);

      rootGroup = new THREE.Group();
      rootGroup.scale.setScalar(0.98);
      rootGroup.rotation.y = -0.34;
      rootGroup.position.set(0.08, -0.04, 0);
      scene.add(rootGroup);

      // White minimalist plinth (WhatPlus style)
      const plinthShape = createRoundedRectShape(2.55, 1.88, 0.12)(THREE);
      const plinthGeo = new THREE.ExtrudeGeometry(plinthShape, {
        depth: 0.16,
        bevelEnabled: true,
        bevelSegments: 3,
        steps: 1,
        bevelSize: 0.018,
        bevelThickness: 0.018
      });
      plinthGeo.rotateX(Math.PI / 2);
      const plinthMat = new THREE.MeshStandardMaterial({
        color: 0xf4f5f7,
        roughness: 0.24,
        metalness: 0.05
      });
      const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
      plinthMesh.position.set(0.12, 0.16, 0.14);
      plinthMesh.castShadow = true;
      plinthMesh.receiveShadow = true;
      rootGroup.add(plinthMesh);

      // Left white studio monitor speaker
      const spkShape = createRoundedRectShape(0.76, 0.88, 0.08)(THREE);
      const spkGeo = new THREE.ExtrudeGeometry(spkShape, {
        depth: 1.38,
        bevelEnabled: true,
        bevelSegments: 2,
        bevelSize: 0.015,
        bevelThickness: 0.015
      });
      spkGeo.rotateX(Math.PI / 2);
      const spkMesh = new THREE.Mesh(spkGeo, plinthMat);
      spkMesh.position.set(-1.72, 1.42, -0.14);
      spkMesh.rotation.y = 0.22;
      spkMesh.castShadow = true;
      spkMesh.receiveShadow = true;
      rootGroup.add(spkMesh);

      const coneMat = new THREE.MeshStandardMaterial({ color: 0x16171c, roughness: 0.48, metalness: 0.2 });
      const tweeter = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 32), coneMat);
      tweeter.rotation.x = Math.PI / 2;
      tweeter.position.set(-1.65, 1.08, 0.31);
      tweeter.rotation.z = -0.22;
      rootGroup.add(tweeter);

      const woofer = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.05, 36), coneMat);
      woofer.rotation.x = Math.PI / 2;
      woofer.position.set(-1.65, 0.58, 0.31);
      woofer.rotation.z = -0.22;
      rootGroup.add(woofer);

      // Upright wire sleeve stand at the rear
      const wireMat = new THREE.MeshStandardMaterial({ color: 0xd4d8e0, roughness: 0.25, metalness: 0.78 });
      const standGroup = new THREE.Group();
      standGroup.position.set(0.14, 0.96, -0.78);
      standGroup.rotation.x = -0.1;
      rootGroup.add(standGroup);

      const wireFrameGeo = new THREE.TorusGeometry(0.84, 0.013, 12, 4);
      wireFrameGeo.rotateZ(Math.PI / 4);
      const wireTop = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.72, 12), wireMat);
      wireTop.rotation.z = Math.PI / 2;
      wireTop.position.set(0, 0.84, -0.02);
      const wireLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.68, 12), wireMat);
      wireLeft.position.set(-0.86, 0, -0.02);
      const wireRight = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.68, 12), wireMat);
      wireRight.position.set(0.86, 0, -0.02);
      standGroup.add(wireTop, wireLeft, wireRight);

      // Upright album sleeve
      const initTex = createFallbackArtTexture(THREE, 'VINYL', accentHex);
      sleeveMat = new THREE.MeshStandardMaterial({
        map: initTex,
        roughness: 0.34,
        metalness: 0.04
      });
      const sleeveMesh = new THREE.Mesh(new THREE.BoxGeometry(1.62, 1.62, 0.03), sleeveMat);
      sleeveMesh.castShadow = true;
      standGroup.add(sleeveMesh);

      // Glowing LED platter underglow ring
      ledMat = new THREE.MeshBasicMaterial({ color: accentHex, transparent: true, opacity: 0.9 });
      const ledRing = new THREE.Mesh(new THREE.TorusGeometry(0.79, 0.032, 16, 64), ledMat);
      ledRing.rotation.x = Math.PI / 2;
      ledRing.position.set(-0.14, 0.175, 0.14);
      rootGroup.add(ledRing);

      ledLight = new THREE.PointLight(accentHex, 1.4, 3.2);
      ledLight.position.set(-0.14, 0.25, 0.14);
      rootGroup.add(ledLight);

      // Vinyl platter + grooves + center label + aluminum weight puck
      vinylGroup = new THREE.Group();
      vinylGroup.position.set(-0.14, 0.205, 0.14);
      rootGroup.add(vinylGroup);

      const grooveTex = createGrooveTexture(THREE);
      const vinylMat = new THREE.MeshStandardMaterial({
        color: 0x0b0c10,
        roughness: 0.16,
        metalness: 0.25,
        bumpMap: grooveTex,
        bumpScale: 0.008
      });
      const discMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.77, 0.77, 0.024, 64), vinylMat);
      discMesh.castShadow = true;
      discMesh.receiveShadow = true;
      vinylGroup.add(discMesh);

      labelMat = new THREE.MeshStandardMaterial({ map: initTex, roughness: 0.45 });
      const labelMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.026, 48), labelMat);
      vinylGroup.add(labelMesh);

      // Brushed aluminum center weight puck (matching image 2)
      const puckMat = new THREE.MeshStandardMaterial({ color: 0xd8dce4, roughness: 0.22, metalness: 0.88 });
      const puckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.085, 48), puckMat);
      puckMesh.position.y = 0.045;
      puckMesh.castShadow = true;
      vinylGroup.add(puckMesh);

      // Matte-black precision tonearm
      const armMat = new THREE.MeshStandardMaterial({ color: 0x16171b, roughness: 0.36, metalness: 0.45 });
      const armBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.16, 32), armMat);
      armBase.position.set(1.0, 0.24, -0.34);
      rootGroup.add(armBase);

      tonearmPivot = new THREE.Group();
      tonearmPivot.position.set(1.0, 0.34, -0.34);
      tonearmPivot.rotation.y = armAngle;
      rootGroup.add(tonearmPivot);

      const counterweight = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.12, 24), armMat);
      counterweight.rotation.x = Math.PI / 2;
      counterweight.position.set(0, 0, -0.14);
      tonearmPivot.add(counterweight);

      const armTube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.96, 16), armMat);
      armTube.rotation.x = Math.PI / 2;
      armTube.position.set(0, 0, 0.42);
      tonearmPivot.add(armTube);

      const headshell = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.035, 0.14), armMat);
      headshell.position.set(-0.03, -0.015, 0.92);
      headshell.rotation.y = -0.35;
      tonearmPivot.add(headshell);

      // Bottom-right rotary Power/Mode knob + LED
      const knobMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.1, 0.09, 32), armMat);
      knobMesh.position.set(1.06, 0.21, 0.78);
      knobMesh.castShadow = true;
      rootGroup.add(knobMesh);

      knobLedMat = new THREE.MeshBasicMaterial({ color: playing ? 0x4ade80 : 0x71717a });
      const knobLed = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 12), knobLedMat);
      knobLed.position.set(1.06, 0.175, 0.63);
      rootGroup.add(knobLed);

      renderer.domElement.addEventListener('click', () => {
        if (onTogglePlay) onTogglePlay();
      });

      container.addEventListener('pointermove', (e) => {
        const rect = container.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        pointerTarget.x = ((e.clientX - rect.left) / rect.width - 0.5) * 0.14;
        pointerTarget.y = ((e.clientY - rect.top) / rect.height - 0.5) * 0.08;
        ensureLoop();
      }, { passive: true });

      container.addEventListener('pointerleave', () => {
        pointerTarget.x = 0;
        pointerTarget.y = 0;
        ensureLoop();
      });

      ro = new ResizeObserver(() => {
        if (!renderer || !camera) return;
        const nw = Math.max(240, container.clientWidth);
        const nh = Math.max(240, container.clientHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
        renderer.render(scene, camera);
      });
      ro.observe(container);

      sceneReady = true;
      if (pendingTrack) setTrack(pendingTrack);
      setAccentColor(accentHex);
      renderer.render(scene, camera);
      ensureLoop();
    } catch (_) {}
  }

  function stepFrame(ts) {
    if (!active || destroyed || !sceneReady) {
      rafId = 0;
      return;
    }
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    let needsMore = false;

    if (playing && vinylGroup) {
      vinylGroup.rotation.y -= dt * 1.45;
      needsMore = true;
    }

    if (tonearmPivot) {
      const diff = targetArmAngle - armAngle;
      if (Math.abs(diff) > 0.002) {
        armAngle += diff * Math.min(1, dt * 6);
        tonearmPivot.rotation.y = armAngle;
        needsMore = true;
      } else if (armAngle !== targetArmAngle) {
        armAngle = targetArmAngle;
        tonearmPivot.rotation.y = armAngle;
      }
    }

    if (rootGroup) {
      const dx = pointerTarget.x - pointerCurrent.x;
      const dy = pointerTarget.y - pointerCurrent.y;
      if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) {
        pointerCurrent.x += dx * Math.min(1, dt * 8);
        pointerCurrent.y += dy * Math.min(1, dt * 8);
        rootGroup.rotation.y = pointerCurrent.x;
        rootGroup.rotation.x = pointerCurrent.y;
        needsMore = true;
      }
    }

    renderer.render(scene, camera);

    if (needsMore) {
      rafId = requestAnimationFrame(stepFrame);
    } else {
      rafId = 0;
      lastTs = 0;
    }
  }

  function ensureLoop() {
    if (!active || !sceneReady || rafId) return;
    lastTs = 0;
    rafId = requestAnimationFrame(stepFrame);
  }

  function setActive(nextActive) {
    active = Boolean(nextActive);
    if (active) {
      if (!sceneReady) initScene();
      else ensureLoop();
    } else if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function setPlaying(nextPlaying) {
    playing = Boolean(nextPlaying);
    targetArmAngle = playing ? -0.34 : 0.08;
    if (knobLedMat) {
      knobLedMat.color.setHex(playing ? 0x4ade80 : 0x71717a);
    }
    ensureLoop();
  }

  function setAccentColor(hex) {
    if (hex) accentHex = hex;
    if (ledMat) ledMat.color.set(accentHex);
    if (ledLight) ledLight.color.set(accentHex);
    if (sceneReady && renderer && scene && camera) {
      renderer.render(scene, camera);
    }
  }

  function setTrack(track) {
    pendingTrack = track;
    if (!sceneReady || !THREE || !sleeveMat || !labelMat) return;
    const url = track && track.img ? track.img : '';
    if (!url) {
      const fb = createFallbackArtTexture(THREE, track?.title || track?.track || 'VINYL', track?.color);
      sleeveMat.map = fb;
      labelMat.map = fb;
      sleeveMat.needsUpdate = true;
      labelMat.needsUpdate = true;
      currentTexUrl = '';
      if (renderer) renderer.render(scene, camera);
      return;
    }
    if (url === currentTexUrl) return;
    currentTexUrl = url;

    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(url, (tex) => {
      if (destroyed) return;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
      sleeveMat.map = tex;
      labelMat.map = tex;
      sleeveMat.needsUpdate = true;
      labelMat.needsUpdate = true;
      if (renderer && scene && camera) renderer.render(scene, camera);
    });
  }

  function destroy() {
    destroyed = true;
    active = false;
    if (rafId) cancelAnimationFrame(rafId);
    if (ro) ro.disconnect();
    if (renderer) renderer.dispose();
  }

  return { setActive, setPlaying, setTrack, setAccentColor, destroy };
}
