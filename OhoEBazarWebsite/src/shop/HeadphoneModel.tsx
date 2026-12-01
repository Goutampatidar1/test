import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export default function HeadphoneModel() {
  const host = useRef<HTMLDivElement>(null),
    [fallback, setFallback] = useState(false);
  const orbit = useRef<OrbitControls | null>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "low-power",
      });
    } catch {
      setFallback(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x25342e);
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
    camera.position.set(3.5, 1.4, 6.7);
    const generator = new THREE.PMREMGenerator(renderer),
      room = new RoomEnvironment(),
      env = generator.fromScene(room, 0.04);
    scene.environment = env.texture;
    room.dispose();
    generator.dispose();
    const model = new THREE.Group();
    scene.add(model);
    const shell = new THREE.MeshStandardMaterial({
      color: 0x212427,
      metalness: 0.76,
      roughness: 0.27,
    });
    const cushion = new THREE.MeshStandardMaterial({
      color: 0x181918,
      metalness: 0.05,
      roughness: 0.84,
    });
    const copper = new THREE.MeshStandardMaterial({
      color: 0xca8553,
      metalness: 0.86,
      roughness: 0.25,
    });
    function mesh(
      g: THREE.BufferGeometry,
      m: THREE.Material,
      parent: THREE.Object3D = model,
    ) {
      const o = new THREE.Mesh(g, m);
      parent.add(o);
      return o;
    }
    const band = new THREE.CatmullRomCurve3(
      Array.from({ length: 31 }, (_, i) => {
        const a = (i * Math.PI) / 30;
        return new THREE.Vector3(
          1.18 * Math.cos(a),
          0.03 + 1.52 * Math.sin(a),
          0,
        );
      }),
    );
    mesh(new THREE.TubeGeometry(band, 50, 0.135, 14, false), cushion).scale.z =
      1.55;
    for (const side of [-1, 1]) {
      const cup = new THREE.Group();
      cup.position.set(side * 1.1, -0.48, 0);
      cup.rotation.z = side * 0.14;
      model.add(cup);
      function disc(
        radius: number,
        width: number,
        y: number,
        mat: THREE.Material,
      ) {
        const d = mesh(
          new THREE.CylinderGeometry(radius, radius, width, 64),
          mat,
          cup,
        );
        d.rotation.z = Math.PI / 2;
        d.scale.x = 0.99;
        d.scale.z = 0.82;
        d.position.x = side * y;
        return d;
      }
      disc(0.76, 0.32, 0, shell);
      disc(0.749, 0.036, 0.17, copper);
      disc(0.702, 0.08, 0.22, shell);
      const pad = mesh(
        new THREE.TorusGeometry(0.53, 0.145, 20, 70),
        cushion,
        cup,
      );
      pad.rotation.y = Math.PI / 2;
      pad.scale.x = 0.81;
      pad.scale.y = 1.12;
      pad.position.x = -side * 0.19;
      const ax = disc(0.205, 0.012, 0.27, copper);
      ax.scale.z = 1;
      const fork = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 1.13, 0.47, 0),
        new THREE.Vector3(side * 1.31, 0.13, 0.23),
        new THREE.Vector3(side * 1.35, -0.36, 0.34),
      ]);
      mesh(new THREE.TubeGeometry(fork, 18, 0.046, 10, false), copper);
    }
    const controls = new OrbitControls(camera, renderer.domElement);
    orbit.current = controls;
    controls.target.set(0, 0.17, 0);
    controls.enablePan = false;
    controls.minDistance = 4.2;
    controls.maxDistance = 10;
    controls.maxPolarAngle = Math.PI * 0.85;
    controls.update();
    const render = () => renderer.render(scene, camera);
    controls.addEventListener("change", render);
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (!h || !w) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      render();
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      orbit.current = null;
      controls.dispose();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      [shell, cushion, copper].forEach((m) => m.dispose());
      env.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);
  return (
    <div>
      {fallback ? (
        <img
          className="studioFilm"
          src="/media/shop/studio-poster.webp"
          alt="Studio headphones"
        />
      ) : (
        <>
          <div
            ref={host}
            className="model"
            aria-label="Interactive 3D headphone design"
          />
          <div className="modelControls">
            <span>Drag to rotate · Pinch to zoom</span>
            <button
              onClick={() => {
                const c = orbit.current;
                if (c) {
                  c.object.position.applyAxisAngle(
                    new THREE.Vector3(0, 1, 0),
                    Math.PI / 6,
                  );
                  c.update();
                }
              }}
            >
              Rotate
            </button>
            <button onClick={() => orbit.current?.reset()}>Reset view</button>
          </div>
        </>
      )}
    </div>
  );
}
