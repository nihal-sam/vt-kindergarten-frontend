import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';

export interface FloatingBlockRig {
  group: THREE.Group;
  basePosition: THREE.Vector3;
  baseRotation: THREE.Euler;
  floatSpeed: number;
  floatAmp: number;
  rotSpeedY: number;
  rotSpeedX: number;
  phase: number;
}

export interface MontessoriSceneAssets {
  rootGroup: THREE.Group;
  rainbowSculpture: THREE.Group;
  archLayers: THREE.Mesh[];
  floatingBlocks: FloatingBlockRig[];
  motesInstanced: THREE.InstancedMesh;
  moteBasePositions: Float32Array;
  dispose: () => void;
}

function createArchGeometry(
  outerRadius: number,
  innerRadius: number,
  depth: number
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerRadius, 0, Math.PI, false);
  shape.lineTo(-innerRadius, 0);
  shape.absarc(0, 0, innerRadius, Math.PI, 0, true);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.035,
    bevelSegments: 4,
    curveSegments: 42,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

export function createMontessoriSceneAssets(
  textures: ProceduralTextureSet
): MontessoriSceneAssets {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const rootGroup = new THREE.Group();

  // Shared PBR Materials with distinct roughness/metalness contrast
  const naturalOakMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.woodAlbedo,
      roughnessMap: textures.woodRoughness,
      roughness: 0.72,
      metalness: 0.04,
    })
  );

  const brushedBrassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd4a853,
      roughness: 0.22,
      metalness: 0.88,
      clearcoat: 0.4,
      clearcoatRoughness: 0.2,
    })
  );

  const sageMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x15803d,
      roughnessMap: textures.woodRoughness,
      roughness: 0.56,
      metalness: 0.05,
    })
  );

  const honeyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughnessMap: textures.woodRoughness,
      roughness: 0.54,
      metalness: 0.05,
    })
  );

  const terracottaMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd96b4e,
      roughnessMap: textures.woodRoughness,
      roughness: 0.6,
      metalness: 0.04,
    })
  );

  const skySlateMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughnessMap: textures.woodRoughness,
      roughness: 0.52,
      metalness: 0.06,
    })
  );

  const creamWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4ede0,
      roughnessMap: textures.woodRoughness,
      roughness: 0.66,
      metalness: 0.02,
    })
  );

  // =========================================================
  // 1. HERO SCULPTURE: Wooden Rainbow Arch & Turned Oak Plinth
  // =========================================================
  const rainbowSculpture = new THREE.Group();
  rainbowSculpture.position.set(0, 0, 0);

  // Part 1: Turned Oak Plinth Base (LatheGeometry, grounded at y=0)
  const plinthProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(2.65, 0.0),
    new THREE.Vector2(2.65, 0.14),
    new THREE.Vector2(2.48, 0.22),
    new THREE.Vector2(2.42, 0.34),
    new THREE.Vector2(0.0, 0.34),
  ];
  const plinthGeo = trackGeo(new THREE.LatheGeometry(plinthProfile, 48));
  const plinthMesh = new THREE.Mesh(plinthGeo, naturalOakMat);
  plinthMesh.castShadow = true;
  plinthMesh.receiveShadow = true;
  rainbowSculpture.add(plinthMesh);

  // Part 2: Brushed Brass Inlay Collar Ring on Plinth
  const brassRingGeo = trackGeo(new THREE.TorusGeometry(2.45, 0.032, 16, 64));
  brassRingGeo.rotateX(Math.PI / 2);
  const brassRingMesh = new THREE.Mesh(brassRingGeo, brushedBrassMat);
  brassRingMesh.position.y = 0.345;
  rainbowSculpture.add(brassRingMesh);

  // Part 3–7: Five Concentric Beveled Wooden Rainbow Arches
  const archSpecs = [
    { outer: 2.15, inner: 1.78, depth: 0.72, mat: terracottaMat },
    { outer: 1.74, inner: 1.38, depth: 0.72, mat: honeyMat },
    { outer: 1.34, inner: 0.99, depth: 0.72, mat: sageMat },
    { outer: 0.95, inner: 0.62, depth: 0.72, mat: skySlateMat },
    { outer: 0.58, inner: 0.24, depth: 0.72, mat: creamWoodMat },
  ];

  const archLayers: THREE.Mesh[] = [];
  archSpecs.forEach((spec, idx) => {
    const geo = trackGeo(createArchGeometry(spec.outer, spec.inner, spec.depth));
    const archMesh = new THREE.Mesh(geo, spec.mat);
    archMesh.position.set(0, 0.35, 0);
    archMesh.castShadow = true;
    archMesh.receiveShadow = true;
    archMesh.userData.baseY = 0.35;
    archMesh.userData.layerIndex = idx;
    rainbowSculpture.add(archMesh);
    archLayers.push(archMesh);
  });

  // Part 8–9: Decorative Brass Dowel Caps Flanking the Arch Base
  const dowelGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.86, 20));
  dowelGeo.rotateX(Math.PI / 2);
  [-1.96, 1.96].forEach((xPos) => {
    const dowel = new THREE.Mesh(dowelGeo, brushedBrassMat);
    dowel.position.set(xPos, 0.44, 0);
    dowel.castShadow = true;
    rainbowSculpture.add(dowel);
  });

  // Part 10: Soft Radial Contact Shadow Plane on Floor (y = 0.015)
  const contactGeo = trackGeo(new THREE.PlaneGeometry(7.2, 7.2));
  contactGeo.rotateX(-Math.PI / 2);
  const contactMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    })
  );
  const contactPlane = new THREE.Mesh(contactGeo, contactMat);
  contactPlane.position.y = 0.015;
  rainbowSculpture.add(contactPlane);

  rootGroup.add(rainbowSculpture);

  // =========================================================
  // 2. FLOATING COMPOSITE GEOMETRIC BLOCKS (3–5 parts each)
  // =========================================================
  const floatingBlocks: FloatingBlockRig[] = [];

  // Helper 1: Beveled Cube Block with Brass Inlay & Painted Frame
  const makeBeveledCubeAssembly = (accentMat: THREE.Material) => {
    const grp = new THREE.Group();
    const sq = new THREE.Shape();
    const s = 0.38;
    sq.moveTo(-s, -s);
    sq.lineTo(s, -s);
    sq.lineTo(s, s);
    sq.lineTo(-s, s);
    sq.closePath();

    const bodyGeo = trackGeo(
      new THREE.ExtrudeGeometry(sq, {
        depth: 0.68,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.06,
        bevelSegments: 3,
      })
    );
    bodyGeo.center();
    const body = new THREE.Mesh(bodyGeo, naturalOakMat);
    body.castShadow = true;
    grp.add(body);

    const discGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.84, 24));
    discGeo.rotateX(Math.PI / 2);
    const disc = new THREE.Mesh(discGeo, accentMat);
    grp.add(disc);

    const ringGeo = trackGeo(new THREE.TorusGeometry(0.26, 0.028, 12, 32));
    const ringFront = new THREE.Mesh(ringGeo, brushedBrassMat);
    ringFront.position.z = 0.41;
    const ringBack = new THREE.Mesh(ringGeo, brushedBrassMat);
    ringBack.position.z = -0.41;
    grp.add(ringFront, ringBack);

    return grp;
  };

  // Helper 2: Montessori Stacking Ring Tower Assembly
  const makeStackingTowerAssembly = () => {
    const grp = new THREE.Group();
    const baseGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.5, 0.14, 28));
    const base = new THREE.Mesh(baseGeo, naturalOakMat);
    base.position.y = -0.35;
    base.castShadow = true;
    grp.add(base);

    const rodGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.82, 16));
    const rod = new THREE.Mesh(rodGeo, brushedBrassMat);
    grp.add(rod);

    const ringSpecs = [
      { r: 0.36, t: 0.1, y: -0.18, mat: sageMat },
      { r: 0.28, t: 0.095, y: 0.02, mat: honeyMat },
      { r: 0.2, t: 0.09, y: 0.2, mat: terracottaMat },
    ];
    ringSpecs.forEach((r) => {
      const tGeo = trackGeo(new THREE.TorusGeometry(r.r, r.t, 16, 36));
      tGeo.rotateX(Math.PI / 2);
      const mesh = new THREE.Mesh(tGeo, r.mat);
      mesh.position.y = r.y;
      mesh.castShadow = true;
      grp.add(mesh);
    });

    const knobGeo = trackGeo(new THREE.SphereGeometry(0.11, 20, 16));
    const knob = new THREE.Mesh(knobGeo, creamWoodMat);
    knob.position.y = 0.42;
    grp.add(knob);
    return grp;
  };

  // Helper 3: House / Prism Toy Block Assembly
  const makePrismHouseAssembly = () => {
    const grp = new THREE.Group();
    const houseShape = new THREE.Shape();
    houseShape.moveTo(-0.36, -0.3);
    houseShape.lineTo(0.36, -0.3);
    houseShape.lineTo(0.36, 0.15);
    houseShape.lineTo(0, 0.46);
    houseShape.lineTo(-0.36, 0.15);
    houseShape.closePath();

    const bodyGeo = trackGeo(
      new THREE.ExtrudeGeometry(houseShape, {
        depth: 0.55,
        bevelEnabled: true,
        bevelThickness: 0.04,
        bevelSize: 0.04,
        bevelSegments: 2,
      })
    );
    bodyGeo.center();
    const body = new THREE.Mesh(bodyGeo, creamWoodMat);
    body.castShadow = true;
    grp.add(body);

    const roofGeo = trackGeo(new THREE.ConeGeometry(0.42, 0.36, 4));
    roofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(roofGeo, terracottaMat);
    roof.position.y = 0.42;
    grp.add(roof);

    const doorGeo = trackGeo(new THREE.CylinderGeometry(0.12, 0.12, 0.66, 16));
    doorGeo.rotateX(Math.PI / 2);
    const door = new THREE.Mesh(doorGeo, skySlateMat);
    door.position.y = -0.14;
    grp.add(door);

    const finialGeo = trackGeo(new THREE.SphereGeometry(0.07, 16, 12));
    const finial = new THREE.Mesh(finialGeo, brushedBrassMat);
    finial.position.y = 0.63;
    grp.add(finial);
    return grp;
  };

  // Helper 4: Turned Spindle & Cone Sculpture
  const makeSpindleConeAssembly = () => {
    const grp = new THREE.Group();
    const baseGeo = trackGeo(new THREE.CylinderGeometry(0.35, 0.38, 0.16, 24));
    const base = new THREE.Mesh(baseGeo, sageMat);
    base.position.y = -0.34;
    grp.add(base);

    const collarGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 24));
    const collar = new THREE.Mesh(collarGeo, brushedBrassMat);
    collar.position.y = -0.22;
    grp.add(collar);

    const coneGeo = trackGeo(new THREE.ConeGeometry(0.3, 0.68, 28));
    const cone = new THREE.Mesh(coneGeo, naturalOakMat);
    cone.position.y = 0.16;
    cone.castShadow = true;
    grp.add(cone);

    const capGeo = trackGeo(new THREE.SphereGeometry(0.09, 16, 12));
    const cap = new THREE.Mesh(capGeo, honeyMat);
    cap.position.y = 0.54;
    grp.add(cap);
    return grp;
  };

  const blockConfigs = [
    {
      group: makeBeveledCubeAssembly(sageMat),
      pos: new THREE.Vector3(-3.35, 2.15, -0.65),
      rot: new THREE.Euler(0.25, 0.4, 0.15),
      floatSpeed: 0.9,
      floatAmp: 0.22,
      rotSpeedY: 0.28,
      rotSpeedX: 0.14,
      phase: 0.2,
    },
    {
      group: makeStackingTowerAssembly(),
      pos: new THREE.Vector3(3.45, 1.9, -0.4),
      rot: new THREE.Euler(-0.15, -0.5, 0.18),
      floatSpeed: 0.78,
      floatAmp: 0.26,
      rotSpeedY: -0.24,
      rotSpeedX: 0.09,
      phase: 1.5,
    },
    {
      group: makePrismHouseAssembly(),
      pos: new THREE.Vector3(-2.6, 3.35, -1.75),
      rot: new THREE.Euler(0.18, 0.6, -0.14),
      floatSpeed: 0.84,
      floatAmp: 0.2,
      rotSpeedY: 0.22,
      rotSpeedX: -0.11,
      phase: 2.7,
    },
    {
      group: makeSpindleConeAssembly(),
      pos: new THREE.Vector3(2.85, 3.2, -1.85),
      rot: new THREE.Euler(-0.22, 0.25, 0.2),
      floatSpeed: 0.95,
      floatAmp: 0.24,
      rotSpeedY: 0.31,
      rotSpeedX: 0.12,
      phase: 4.1,
    },
    {
      group: makeBeveledCubeAssembly(honeyMat),
      pos: new THREE.Vector3(0.45, 3.75, -2.35),
      rot: new THREE.Euler(0.35, -0.35, 0.22),
      floatSpeed: 0.72,
      floatAmp: 0.18,
      rotSpeedY: -0.2,
      rotSpeedX: 0.16,
      phase: 5.2,
    },
  ];

  blockConfigs.forEach((cfg) => {
    cfg.group.position.copy(cfg.pos);
    cfg.group.rotation.copy(cfg.rot);
    rootGroup.add(cfg.group);
    floatingBlocks.push({
      group: cfg.group,
      basePosition: cfg.pos.clone(),
      baseRotation: cfg.rot.clone(),
      floatSpeed: cfg.floatSpeed,
      floatAmp: cfg.floatAmp,
      rotSpeedY: cfg.rotSpeedY,
      rotSpeedX: cfg.rotSpeedX,
      phase: cfg.phase,
    });
  });

  // =========================================================
  // 3. INSTANCED FLOATING SUNLIT WOODEN BEADS (> 20 instances)
  // =========================================================
  const moteCount = 36;
  const moteGeo = trackGeo(new THREE.SphereGeometry(0.065, 14, 12));
  const moteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.45,
      metalness: 0.15,
    })
  );
  const motesInstanced = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
  const moteBasePositions = new Float32Array(moteCount * 3);
  const dummy = new THREE.Object3D();
  const palette = [
    new THREE.Color(0x15803d),
    new THREE.Color(0xd97706),
    new THREE.Color(0xd96b4e),
    new THREE.Color(0x0284c7),
    new THREE.Color(0xd4a853),
  ];

  for (let i = 0; i < moteCount; i += 1) {
    const angle = (i / moteCount) * Math.PI * 2;
    const radius = 3.6 + ((i * 19) % 10) * 0.36;
    const x = Math.cos(angle) * radius;
    const y = 0.6 + ((i * 29) % 14) * 0.26;
    const z = Math.sin(angle) * radius - 1.2;

    moteBasePositions[i * 3] = x;
    moteBasePositions[i * 3 + 1] = y;
    moteBasePositions[i * 3 + 2] = z;

    dummy.position.set(x, y, z);
    const scale = 0.7 + ((i * 7) % 5) * 0.15;
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    motesInstanced.setMatrixAt(i, dummy.matrix);
    motesInstanced.setColorAt(i, palette[i % palette.length]);
  }
  motesInstanced.instanceMatrix.needsUpdate = true;
  if (motesInstanced.instanceColor) motesInstanced.instanceColor.needsUpdate = true;
  motesInstanced.computeBoundingSphere();
  rootGroup.add(motesInstanced);

  return {
    rootGroup,
    rainbowSculpture,
    archLayers,
    floatingBlocks,
    motesInstanced,
    moteBasePositions,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
