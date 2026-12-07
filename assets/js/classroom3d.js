// 3D classroom stage for the video-simulation scripts.
// Characters are generated from the script's speakers; the current speaker steps forward, glows and is labelled.
import * as THREE from "../vendor/three.module.min.js";

const ADULT = /^(mr|mrs|ms|miss|malam|mallam|mallama|dr|prof|principal|head|teacher|mentor|vice|proprietor|parent|father|mother|village|emir|chief|officer|trcn|housemaster|counsellor)/i;
const SKIN = [0x5a3a24, 0x6b4428, 0x7a4e2e, 0x4a2f1c, 0x8a5a36];
const CLOTH = [0x0f766e, 0x1d4ed8, 0xb45309, 0x7c3aed, 0xbe123c, 0x15803d, 0x0369a1, 0xa16207];

function boardTexture(title) {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 512;
  const g = c.getContext("2d");
  g.fillStyle = "#123d2c"; g.fillRect(0, 0, 1024, 512);
  g.strokeStyle = "rgba(255,255,255,.08)";
  for (let i = 0; i < 40; i++) { g.beginPath(); g.moveTo(Math.random() * 1024, Math.random() * 512); g.lineTo(Math.random() * 1024, Math.random() * 512); g.stroke(); }
  g.fillStyle = "#f1f5f2"; g.font = "bold 54px 'Plus Jakarta Sans', sans-serif"; g.textAlign = "center";
  const words = (title || "").split(" "); let line = "", y = 210; const lines = [];
  words.forEach(w => { if (g.measureText(line + w).width > 900) { lines.push(line); line = ""; } line += w + " "; });
  lines.push(line);
  lines.slice(0, 3).forEach((l, i) => g.fillText(l.trim(), 512, y + i * 70 - (lines.length - 1) * 30));
  g.font = "28px 'Plus Jakarta Sans', sans-serif"; g.fillStyle = "#fbbf24"; g.fillText("TRCN CPD · Video simulation", 512, 460);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function person(i, adult) {
  const g = new THREE.Group();
  const h = adult ? 1 : 0.78;
  const cloth = new THREE.MeshStandardMaterial({ color: CLOTH[i % CLOTH.length], roughness: 0.6 });
  const skin = new THREE.MeshStandardMaterial({ color: SKIN[i % SKIN.length], roughness: 0.7 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32 * h, 0.75 * h, 6, 16), cloth);
  body.position.y = 0.75 * h;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27 * h, 24, 24), skin);
  head.position.y = 1.55 * h;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 40), new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02;
  g.add(body, head, ring);
  if (adult && i % 3 === 0) { // head wrap / cap for variety
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.16, 20), new THREE.MeshStandardMaterial({ color: CLOTH[(i + 3) % CLOTH.length] }));
    cap.position.y = 1.78; g.add(cap);
  }
  g.userData = { ring, head, baseY: 0, h };
  return g;
}

export function createClassroom(container) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }); }
  catch { container.classList.add("no-webgl"); return { setCast() {}, setScene() {}, speak() {}, dispose() {}, ok: false }; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.setClearColor(0x05140f);
  container.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x05140f, 14, 30);
  const camera = new THREE.PerspectiveCamera(42, 2, 0.1, 100);
  camera.position.set(0, 4.2, 10.5);

  scene.add(new THREE.HemisphereLight(0xd9fbe9, 0x0b2a1f, 0.9));
  const sun = new THREE.DirectionalLight(0xfff1d6, 1.6);
  sun.position.set(5, 9, 6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun);
  const spot = new THREE.SpotLight(0xfbbf24, 0, 14, 0.5, 0.6);
  spot.position.set(0, 7, 3); scene.add(spot, spot.target);

  // Room
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(26, 18), new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(26, 9), new THREE.MeshStandardMaterial({ color: 0xe8dcc3, roughness: 1 }));
  wall.position.set(0, 4.5, -5); scene.add(wall);
  const stripe = new THREE.Mesh(new THREE.PlaneGeometry(26, 1.4), new THREE.MeshStandardMaterial({ color: 0x0f766e }));
  stripe.position.set(0, 0.7, -4.99); scene.add(stripe);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.2), new THREE.MeshStandardMaterial({ map: boardTexture(""), roughness: 0.9 }));
  board.position.set(0, 3.4, -4.95); scene.add(board);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(7.3, 3.5, 0.08), new THREE.MeshStandardMaterial({ color: 0x5b3a1e }));
  frame.position.set(0, 3.4, -5.0); scene.add(frame);
  // Windows (light patches)
  [-9, 9].forEach(x => {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(3, 2.2), new THREE.MeshBasicMaterial({ color: 0xbfe9ff }));
    w.position.set(x, 4, -4.97); scene.add(w);
  });
  // Desks
  const deskMat = new THREE.MeshStandardMaterial({ color: 0x8b5e34, roughness: 0.8 });
  for (let r = 0; r < 3; r++) for (let c = -2; c <= 2; c++) {
    const d = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 0.8), deskMat);
    d.position.set(c * 2.3, 0.85, 1 + r * 1.8); d.castShadow = true; d.receiveShadow = true; scene.add(d);
    [[-0.75, -0.3], [0.75, -0.3], [-0.75, 0.3], [0.75, 0.3]].forEach(([x, z]) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.85, 0.06), deskMat);
      leg.position.set(c * 2.3 + x, 0.42, 1 + r * 1.8 + z); scene.add(leg);
    });
  }
  const tdesk = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.95, 1), new THREE.MeshStandardMaterial({ color: 0x6d4527 }));
  tdesk.position.set(4.2, 0.48, -3); tdesk.castShadow = true; scene.add(tdesk);

  // Extras (non-speaking pupils) for atmosphere
  const extras = new THREE.Group(); scene.add(extras);
  for (let r = 0; r < 3; r++) for (let c = -2; c <= 2; c++) {
    if (Math.random() < 0.35) continue;
    const p = person(r * 5 + c + 20, false);
    p.position.set(c * 2.3 + (Math.random() < 0.5 ? -0.4 : 0.4), 0, 1.6 + r * 1.8);
    p.scale.setScalar(0.92); extras.add(p);
  }

  let cast = {}, castGroup = new THREE.Group(); scene.add(castGroup);
  let speaker = null, camTarget = new THREE.Vector3(0, 1.6, 0), camPos = new THREE.Vector3(0, 4.2, 10.5);
  const label = document.createElement("div");
  label.className = "name-tag";
  Object.assign(label.style, { position: "absolute", transform: "translate(-50%,-100%)", padding: ".2rem .6rem", borderRadius: "999px", background: "rgba(251,191,36,.95)", color: "#241800", fontWeight: "800", fontSize: ".8rem", pointerEvents: "none", display: "none", whiteSpace: "nowrap" });
  container.appendChild(label);

  function setCast(names) {
    castGroup.clear(); cast = {};
    const adults = names.filter(n => ADULT.test(n)), kids = names.filter(n => !ADULT.test(n));
    adults.forEach((n, i) => {
      const p = person(i, true);
      const x = adults.length === 1 ? -1.5 : -3 + (6 / Math.max(1, adults.length - 1)) * i;
      p.position.set(x, 0, -2.6 + (i % 2) * 0.4);
      p.lookAt(0, 0, 8);
      castGroup.add(p); cast[n] = p;
    });
    kids.forEach((n, i) => {
      const p = person(i + 7, false);
      const col = (i % 5) - 2, row = Math.floor(i / 5);
      p.position.set(col * 2.3 + 0.4, 0, 0.3 + row * 1.8);
      castGroup.add(p); cast[n] = p;
    });
  }

  function setScene(sc, n) {
    board.material.map?.dispose();
    board.material.map = boardTexture(sc ? `${sc.label || "Scene"} ${n}: ${sc.title}` : "");
    board.material.needsUpdate = true;
    speak(null);
  }

  function speak(name) {
    Object.values(cast).forEach(p => { p.userData.ring.material.opacity = 0; });
    speaker = name && cast[name] ? cast[name] : null;
    if (speaker) {
      speaker.userData.ring.material.opacity = 0.95;
      const p = speaker.position;
      camTarget.set(p.x * 0.6, 1.4, p.z * 0.5);
      camPos.set(p.x * 0.55, 3.2, p.z + 6.5);
      spot.intensity = 60; spot.position.set(p.x, 6.5, p.z + 2); spot.target.position.copy(p);
      label.textContent = name; label.style.display = "block";
    } else {
      camTarget.set(0, 1.8, -0.5); camPos.set(0, 4.4, 10.5); spot.intensity = 0; label.style.display = "none";
    }
  }

  function resize() {
    const w = container.clientWidth, h = container.clientHeight || w / 2;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(container); resize();

  const clock = new THREE.Clock(); let alive = true;
  const look = new THREE.Vector3(0, 1.8, -0.5);
  (function loop() {
    if (!alive) return;
    const t = clock.getElapsedTime();
    camera.position.lerp(camPos, 0.04);
    look.lerp(camTarget, 0.05);
    camera.position.x += Math.sin(t * 0.25) * 0.004;
    camera.lookAt(look);
    Object.values(cast).forEach((p, i) => {
      const talking = p === speaker;
      p.userData.head.position.y = 1.55 * p.userData.h + (talking ? Math.abs(Math.sin(t * 9)) * 0.05 : Math.sin(t * 1.5 + i) * 0.01);
      p.rotation.z = talking ? Math.sin(t * 3) * 0.03 : 0;
      p.userData.ring.rotation.z = t;
    });
    extras.children.forEach((p, i) => { p.userData.head.position.y = 1.55 * p.userData.h + Math.sin(t * 1.2 + i) * 0.012; });
    if (speaker) {
      const v = speaker.position.clone(); v.y = 2.3 * speaker.userData.h; v.project(camera);
      label.style.left = ((v.x + 1) / 2 * 100) + "%"; label.style.top = ((1 - v.y) / 2 * 100) + "%";
    }
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  })();

  return {
    ok: true, setCast, setScene, speak,
    dispose() { alive = false; ro.disconnect(); renderer.dispose(); renderer.domElement.remove(); label.remove(); }
  };
}
