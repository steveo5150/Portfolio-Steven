import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { Mesh as FmfMesh } from '../lib/fmf/geometry.ts';
import { flowBasis, triangleNormal } from '../lib/fmf/geometry.ts';

/**
 * Renders the generated CubeSat with its windward faces highlighted and the
 * flow direction drawn as an arrow.
 *
 * The point of the colouring is to make the projected-area number legible: the
 * highlighted triangles are exactly the ones the area calculation sums, and the
 * grey ones are exactly the ones it skips.
 */
export default function CubeSatViewer({
  mesh,
  flow,
  className = '',
}: {
  mesh: FmfMesh;
  flow: readonly [number, number, number];
  className?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);

  // Long-lived Three.js objects, created once and mutated on update.
  const sceneRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    group: THREE.Group;
    arrow: THREE.ArrowHelper;
    dispose: () => void;
  } | null>(null);

  // --- one-time setup --------------------------------------------------------
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    scene.background = null;

    const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 100);
    camera.position.set(0.55, 0.38, 0.55);
    camera.lookAt(0, 0, 0);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      // No WebGL (old browser, blocked, headless). The numeric readouts in the
      // parent still work, so fail quietly rather than breaking the page.
      // Built with createElement/textContent rather than innerHTML -- there is
      // no user data here, but keeping the codebase free of HTML sinks entirely
      // means there is nothing for a reviewer (or a future edit) to get wrong.
      const note = document.createElement('p');
      note.textContent = '3D preview needs WebGL. The computed values below still work.';
      note.className = 'p-8 text-center text-sm text-[var(--colorMutedText)]';
      host.replaceChildren(note);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    host.appendChild(renderer.domElement);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';

    scene.add(new THREE.AmbientLight(0xffffff, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(1, 1.4, 0.8);
    scene.add(key);

    const group = new THREE.Group();
    scene.add(group);

    const arrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 0, 0),
      0.42,
      0x4cc9f0,
      0.07,
      0.045,
    );
    scene.add(arrow);

    // --- drag to orbit, pinch/wheel to zoom (hand-rolled; OrbitControls lives
    // in three/examples and would pull in another entry point) ---------------
    let azimuth = Math.PI * 0.25;
    let polar = Math.PI * 0.35;
    let radius = 0.85;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const applyCamera = () => {
      camera.position.set(
        radius * Math.sin(polar) * Math.cos(azimuth),
        radius * Math.cos(polar),
        radius * Math.sin(polar) * Math.sin(azimuth),
      );
      camera.lookAt(0, 0, 0);
    };
    applyCamera();

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      renderer.domElement.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      azimuth -= (e.clientX - lastX) * 0.01;
      polar = Math.min(Math.PI - 0.08, Math.max(0.08, polar - (e.clientY - lastY) * 0.01));
      lastX = e.clientX;
      lastY = e.clientY;
      applyCamera();
    };
    const onPointerUp = (e: PointerEvent) => {
      dragging = false;
      if (renderer.domElement.hasPointerCapture(e.pointerId))
        renderer.domElement.releasePointerCapture(e.pointerId);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      radius = Math.min(2.2, Math.max(0.35, radius + e.deltaY * 0.0012));
      applyCamera();
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const resize = () => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    let raf = 0;
    const tick = () => {
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick();

    const dispose = () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
    };

    sceneRef.current = { renderer, scene, camera, group, arrow, dispose };
    return dispose;
  }, []);

  // --- rebuild geometry whenever the mesh or flow direction changes ----------
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;

    const { group, arrow } = ctx;

    // Clear previous geometry.
    for (const child of [...group.children]) {
      group.remove(child);
      const m = child as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | undefined;
      mat?.dispose();
    }

    const { I } = flowBasis(flow);
    arrow.setDirection(new THREE.Vector3(I[0], I[1], I[2]));

    // Split triangles into windward (counted by projectedArea) and leeward.
    const windward: number[] = [];
    const leeward: number[] = [];
    for (let i = 0; i < mesh.triCount; i++) {
      const n = triangleNormal(mesh, i);
      const facing = n[0] * I[0] + n[1] * I[1] + n[2] * I[2] < 0;
      const target = facing ? windward : leeward;
      const o = i * 9;
      for (let k = 0; k < 9; k++) target.push(mesh.tris[o + k]!);
    }

    const addGroup = (verts: number[], color: number, opacity: number) => {
      if (verts.length === 0) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      g.computeVertexNormals();
      group.add(
        new THREE.Mesh(
          g,
          new THREE.MeshStandardMaterial({
            color,
            opacity,
            transparent: opacity < 1,
            roughness: 0.55,
            metalness: 0.15,
            side: THREE.DoubleSide,
          }),
        ),
      );
    };

    addGroup(windward, 0x4cc9f0, 1);
    addGroup(leeward, 0x334066, 0.55);
  }, [mesh, flow]);

  return (
    <div
      ref={hostRef}
      className={`relative min-h-72 w-full cursor-grab active:cursor-grabbing ${className}`}
      aria-label="Interactive 3D view of the generated CubeSat. Drag to rotate the camera."
      role="img"
    />
  );
}
