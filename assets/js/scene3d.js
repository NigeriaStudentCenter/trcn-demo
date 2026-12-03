// Full-page 3D background: a knowledge "crystal" with four orbiting domain worlds and a particle network.
import * as THREE from "../vendor/three.module.min.js";

const DOMAIN_COLORS = [0x34d399, 0x38bdf8, 0xfbbf24, 0xc084fc];

export function startBackground(canvas) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch (e) {
    canvas.style.display = "none";
    return { setMode() {} };
  }
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x04140e, 0.035);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
  camera.position.set(0, 0, 18);

  scene.add(new THREE.AmbientLight(0x88ffcc, 0.35));
  const key = new THREE.PointLight(0x34d399, 60, 60); key.position.set(6, 6, 10); scene.add(key);
  const rim = new THREE.PointLight(0xfbbf24, 40, 60); rim.position.set(-8, -4, 6); scene.add(rim);

  const root = new THREE.Group();
  scene.add(root);

  // Central crystal
  const crystal = new THREE.Group();
  const coreGeo = new THREE.IcosahedronGeometry(2.4, 1);
  const core = new THREE.Mesh(coreGeo, new THREE.MeshStandardMaterial({ color: 0x0f9f6e, metalness: 0.4, roughness: 0.25, flatShading: true, emissive: 0x043d2b, emissiveIntensity: 0.6, transparent: true, opacity: 0.92 }));
  const wire = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(3.1, 1)), new THREE.LineBasicMaterial({ color: 0x6ee7b7, transparent: true, opacity: 0.35 }));
  crystal.add(core, wire);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(4.3, 0.025, 8, 160), new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.55 }));
  halo.rotation.x = Math.PI / 2.3;
  crystal.add(halo);
  root.add(crystal);

  // Four domain orbs
  const orbs = DOMAIN_COLORS.map((c, i) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.55, 32, 32), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.2 }));
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 0.86, 48), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, transparent: true, opacity: 0.5 }));
    ring.rotation.x = Math.PI / 2.6;
    g.add(m, ring);
    g.userData = { r: 6.2 + (i % 2) * 1.1, speed: 0.12 + i * 0.025, phase: (i / 4) * Math.PI * 2, tilt: 0.35 - i * 0.18 };
    root.add(g);
    return g;
  });

  // Particle network
  const N = 900;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const cA = new THREE.Color(0x34d399), cB = new THREE.Color(0xfbbf24);
  for (let i = 0; i < N; i++) {
    const r = 9 + Math.random() * 30, t = Math.random() * Math.PI * 2, p = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = r * Math.sin(p) * Math.cos(t);
    pos[i * 3 + 1] = r * Math.sin(p) * Math.sin(t) * 0.6;
    pos[i * 3 + 2] = r * Math.cos(p) - 10;
    const c = cA.clone().lerp(cB, Math.random() < 0.18 ? 1 : Math.random() * 0.25);
    col.set([c.r, c.g, c.b], i * 3);
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  pg.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const points = new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.09, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false }));
  scene.add(points);

  // Lines linking nearby particles (computed once)
  const linePos = [];
  for (let i = 0; i < 260; i++) {
    for (let j = i + 1; j < 260; j++) {
      const dx = pos[i * 3] - pos[j * 3], dy = pos[i * 3 + 1] - pos[j * 3 + 1], dz = pos[i * 3 + 2] - pos[j * 3 + 2];
      if (dx * dx + dy * dy + dz * dz < 18) linePos.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]);
    }
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute("position", new THREE.Float32BufferAttribute(linePos, 3));
  const net = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.12 }));
  scene.add(net);

  let mode = "hero", target = { x: 0, y: 0 }, mouse = { x: 0, y: 0 }, scrollY = 0;
  addEventListener("pointermove", e => { mouse.x = e.clientX / innerWidth - 0.5; mouse.y = e.clientY / innerHeight - 0.5; }, { passive: true });
  addEventListener("scroll", () => { scrollY = window.scrollY; }, { passive: true });

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    root.position.x = w > 980 && mode === "hero" ? 5.2 : 0;
  }
  addEventListener("resize", resize);
  resize();

  const clock = new THREE.Clock();
  let running = true;
  document.addEventListener("visibilitychange", () => { running = !document.hidden; if (running) loop(); });
  function loop() {
    if (!running) return;
    const t = clock.getElapsedTime() * (reduced ? 0.2 : 1);
    target.x += (mouse.x - target.x) * 0.04; target.y += (mouse.y - target.y) * 0.04;
    const calm = mode !== "hero";
    crystal.rotation.y = t * 0.18; crystal.rotation.x = Math.sin(t * 0.3) * 0.2;
    halo.rotation.z = t * 0.4;
    orbs.forEach(o => {
      const u = o.userData, a = u.phase + t * u.speed;
      o.position.set(Math.cos(a) * u.r, Math.sin(a * 1.3) * 1.2 + Math.sin(a) * u.tilt * u.r * 0.4, Math.sin(a) * u.r * 0.55);
      o.children[1].rotation.z = t;
    });
    points.rotation.y = t * 0.015; net.rotation.y = t * 0.015;
    root.rotation.y = target.x * 0.5; root.rotation.x = target.y * 0.3;
    camera.position.y = -scrollY * 0.004;
    const s = calm ? 0.55 : 1;
    root.scale.lerp(new THREE.Vector3(s, s, s), 0.05);
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
  loop();

  return {
    setMode(m) {
      mode = m;
      canvas.style.opacity = m === "hero" ? "1" : "0.35";
      resize();
    }
  };
}

export { tiltAll } from "./tilt.js";
