import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Compass,
  DoorOpen,
  Eye,
  Footprints,
  LogOut,
  Search,
  Train,
  UserCheck,
  X,
} from 'lucide-react';

export interface Train3DPassenger {
  id: number;
  student_id: number | null;
  student_uid: string | null;
  student_name: string | null;
  passenger_name: string;
  coach: string | null;
  seat_number: number | null;
  berth_type: string | null;
  booking_status: string;
  pnr: string;
  class_name: string | null;
  district_name: string | null;
  village_name: string | null;
  journey_id: number;
}

export interface Train3DCoachSlot {
  code: string;
  label: string;
  cls: 'LOCO' | 'SLR' | 'GS' | '1A' | '2A' | '3A' | 'PC' | 'SL';
  title: string;
  totalBerths: number;
  passengers: Train3DPassenger[];
}

interface Train3DViewerProps {
  trainNumber: string;
  trainName: string;
  stationName?: string;
  slots: Train3DCoachSlot[];
  activeCoachCode: string;
  selectedPassengerId: number | null;
  onSelectCoach: (coachCode: string) => void;
  onSelectPassenger: (passenger: Train3DPassenger) => void;
}

type ViewMode = 'station-walk' | 'coach-walk' | 'train-orbit';
type CameraPov = 'third-person' | 'first-person';

// Pre-allocated math helpers (zero GC inside animation loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _rayMouse = new THREE.Vector2();

const COACH_LEN = 12.2;
const COACH_GAP = 0.65;
const COACH_STEP = COACH_LEN + COACH_GAP;
const COACH_W = 3.1;
const COACH_H = 3.35;

// Station platform sits right next to the train (+Z side)
const PLATFORM_Y = 0.96;
const PLATFORM_EDGE_Z = 2.08;
const PLATFORM_WIDTH = 7.4;

const CLASS_LIVERY: Record<
  Train3DCoachSlot['cls'],
  { base: number; booked: number; accent: number; roof: number; pill: string; name: string }
> = {
  LOCO: { base: 0xc81e1e, booked: 0xc81e1e, accent: 0xf8fafc, roof: 0x334155, pill: 'bg-red-600 text-white', name: 'WAP-7 Engine' },
  SLR: { base: 0x475569, booked: 0x475569, accent: 0x94a3b8, roof: 0x64748b, pill: 'bg-slate-600 text-white', name: 'Luggage / Guard' },
  GS: { base: 0x64748b, booked: 0x475569, accent: 0xcbd5e1, roof: 0x94a3b8, pill: 'bg-slate-500 text-white', name: 'General (Unreserved)' },
  '1A': { base: 0x7c2d12, booked: 0xb45309, accent: 0xfde68a, roof: 0x9ca3af, pill: 'bg-amber-700 text-white', name: 'First AC (1A)' },
  '2A': { base: 0x6b2149, booked: 0x9333ea, accent: 0xf5d0fe, roof: 0x9ca3af, pill: 'bg-purple-600 text-white', name: 'AC 2 Tier (2A)' },
  '3A': { base: 0x5c3a47, booked: 0x0284c7, accent: 0xbae6fd, roof: 0x9ca3af, pill: 'bg-sky-600 text-white', name: 'AC 3 Tier (3A)' },
  PC: { base: 0xc2410c, booked: 0xea580c, accent: 0xffedd5, roof: 0x64748b, pill: 'bg-orange-600 text-white', name: 'Pantry Car (Khana)' },
  SL: { base: 0x3b4d70, booked: 0x2563eb, accent: 0x93c5fd, roof: 0x9ca3af, pill: 'bg-blue-600 text-white', name: 'Sleeper (SL)' },
};

const SHIRT_PALETTE = [0x2563eb, 0x059669, 0xd97706, 0x7c3aed, 0xdb2777, 0x0891b2, 0xe11d48, 0x4f46e5];

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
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

function makeLabelSprite(
  lines: string[],
  bg: string,
  fg: string,
  borderColor: string,
  width = 256,
  height = 96,
  scaleX = 2.4,
  scaleY = 0.9,
  maxAniso = 4
): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(6, 6, width - 12, height - 12, 18);
  ctx.fill();

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (lines.length === 1) {
    ctx.font = '800 34px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(lines[0], width / 2, height / 2 + 1, width - 24);
  } else {
    ctx.font = '800 30px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(lines[0], width / 2, height * 0.36, width - 24);
    ctx.font = '600 22px "DM Sans", system-ui, sans-serif';
    ctx.globalAlpha = 0.92;
    ctx.fillText(lines[1], width / 2, height * 0.72, width - 24);
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scaleX, scaleY, 1);
  return sprite;
}

function makeStationBoardTexture(stationTitle: string, subtitle: string, maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  // Classic Indian Railways bright yellow station board with thick black border
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 498, 178);

  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 44px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(stationTitle.toUpperCase(), 256, 76, 460);

  ctx.font = '700 26px "DM Sans", system-ui, sans-serif';
  ctx.fillStyle = '#1e293b';
  ctx.fillText(subtitle, 256, 134, 460);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function makePlatformTileTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(90, 3);
  tex.anisotropy = maxAniso;
  return tex;
}

function makeFloorTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#475569';
  for (let i = 0; i < 420; i++) {
    ctx.fillRect((i * 53) % 256, (i * 97) % 256, 4, 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 18);
  tex.anisotropy = maxAniso;
  return tex;
}

function makeBallastTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#5b564e';
  ctx.fillRect(0, 0, 256, 256);
  const tones = ['#736c63', '#49453f', '#827b71', '#655f57'];
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = tones[i % tones.length];
    ctx.fillRect((i * 37) % 256, (i * 71) % 256, 5, 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(70, 2);
  tex.anisotropy = maxAniso;
  return tex;
}

// Articulated Walkable 3D Explorer Character ("Admi" — 10-part THREE.Group with animated limbs)
interface ExplorerRig {
  root: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  body: THREE.Group;
}

function createWalkableExplorerCharacter(): ExplorerRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xdba680, roughness: 0.65, metalness: 0.02 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.62, metalness: 0.08 });
  const trouserMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.02 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.15 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.72, metalness: 0.06 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.85 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });

  // Ground shadow disc under feet
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.32, 18),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  root.add(shadow);

  // Left & Right Articulated Legs (pivot at hip y = 0.74)
  const makeLeg = (x: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.74, 0);
    const legMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.66, 0.15), trouserMat);
    legMesh.position.y = -0.33;
    pivot.add(legMesh);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.1, 0.24), shoeMat);
    shoe.position.set(0, -0.69, 0.04);
    pivot.add(shoe);
    return pivot;
  };
  const leftLeg = makeLeg(-0.1);
  const rightLeg = makeLeg(0.1);
  body.add(leftLeg, rightLeg);

  // Torso (Kurta / Traveler Shirt)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.54, 0.22), jacketMat);
  torso.position.set(0, 1.02, 0);
  body.add(torso);

  // Travel Backpack on back (-Z side, character faces +Z)
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.4, 0.16), packMat);
  backpack.position.set(0, 1.03, -0.18);
  body.add(backpack);

  // Left & Right Articulated Arms (pivot at shoulder y = 1.24)
  const makeArm = (x: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 1.24, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.46, 0.12), jacketMat);
    arm.position.y = -0.22;
    pivot.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), skinMat);
    hand.position.y = -0.47;
    pivot.add(hand);
    return pivot;
  };
  const leftArm = makeArm(-0.26);
  const rightArm = makeArm(0.26);
  body.add(leftArm, rightArm);

  // Head + Hair + Cap
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), skinMat);
  head.position.set(0, 1.44, 0);
  body.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.155, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    hairMat
  );
  hair.position.set(0, 1.46, -0.01);
  body.add(hair);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.075, 14), capMat);
  cap.position.set(0, 1.58, 0);
  body.add(cap);

  return { root, leftLeg, rightLeg, leftArm, rightArm, body };
}

// Seated 3D Student Avatar sitting on a berth (composite 8-part THREE.Group)
function createSeatedStudentAvatar(shirtColorHex: number, isHighlighted: boolean): THREE.Group {
  const person = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd8a47f, roughness: 0.65, metalness: 0.02 });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: isHighlighted ? 0x10b981 : shirtColorHex,
    roughness: 0.72,
    metalness: 0.04,
    emissive: isHighlighted ? 0x064e3b : 0x000000,
    emissiveIntensity: isHighlighted ? 0.38 : 0,
  });
  const trouserMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.02 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.85, metalness: 0.05 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6, metalness: 0.05 });

  const thighs = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.34), trouserMat);
  thighs.position.set(0, 0.06, 0.06);
  person.add(thighs);

  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.24, 0.11), trouserMat);
  leftLeg.position.set(-0.085, -0.05, 0.21);
  person.add(leftLeg);

  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.24, 0.11), trouserMat);
  rightLeg.position.set(0.085, -0.05, 0.21);
  person.add(rightLeg);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.38, 0.2), shirtMat);
  torso.position.set(0, 0.3, -0.04);
  person.add(torso);

  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.26, 0.1), shirtMat);
  leftArm.position.set(-0.21, 0.25, 0.02);
  leftArm.rotation.x = -0.55;
  person.add(leftArm);

  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.26, 0.1), shirtMat);
  rightArm.position.set(0.21, 0.25, 0.02);
  rightArm.rotation.x = -0.55;
  person.add(rightArm);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), skinMat);
  head.position.set(0, 0.61, -0.03);
  person.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.129, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hair.position.set(0, 0.625, -0.04);
  person.add(hair);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.105, 0.065, 14), capMat);
  cap.position.set(0, 0.72, -0.03);
  person.add(cap);

  if (isHighlighted) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.25, 0.33, 24),
      new THREE.MeshBasicMaterial({ color: 0x34d399, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.015, 0.04);
    person.add(ring);
  }

  return person;
}

// Build Composite WAP-7 Locomotive
function buildLocomotive(trainNumber: string, maxAniso: number): THREE.Group {
  const group = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.32, metalness: 0.28 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.18 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.52, metalness: 0.72 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.85 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(COACH_LEN + 0.6, 0.45, COACH_W), darkMetal);
  chassis.position.y = 0.92;
  group.add(chassis);

  const body = new THREE.Mesh(new THREE.BoxGeometry(COACH_LEN, 2.35, COACH_W - 0.08), whiteMat);
  body.position.y = 2.3;
  group.add(body);

  const redStripe = new THREE.Mesh(new THREE.BoxGeometry(COACH_LEN + 0.04, 1.15, COACH_W - 0.04), redMat);
  redStripe.position.y = 1.9;
  group.add(redStripe);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.6, COACH_W - 0.16), redMat);
  nose.position.set(COACH_LEN / 2 + 0.32, 1.95, 0);
  group.add(nose);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.78, COACH_W - 0.6), glassMat);
  windshield.position.set(COACH_LEN / 2 + 0.05, 2.82, 0);
  windshield.rotation.z = -0.18;
  group.add(windshield);

  const lampGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.1, 12);
  lampGeo.rotateZ(Math.PI / 2);
  [-0.78, 0.78].forEach((z) => {
    const lamp = new THREE.Mesh(lampGeo, lampMat);
    lamp.position.set(COACH_LEN / 2 + 0.78, 1.55, z);
    group.add(lamp);
  });

  const roof = new THREE.Mesh(new THREE.BoxGeometry(COACH_LEN - 0.6, 0.32, COACH_W - 0.55), darkMetal);
  roof.position.y = 3.62;
  group.add(roof);

  [-3.2, 3.2].forEach((px) => {
    const pantoBase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 1.1), darkMetal);
    pantoBase.position.set(px, 3.85, 0);
    group.add(pantoBase);
    const arm1 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.07, 0.08), redMat);
    arm1.position.set(px - 0.2, 4.25, 0);
    arm1.rotation.z = 0.55;
    group.add(arm1);
    const collector = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 1.55), darkMetal);
    collector.position.set(px + 0.35, 4.65, 0);
    group.add(collector);
  });

  const wheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.16, 16);
  wheelGeo.rotateX(Math.PI / 2);
  [-3.8, 3.8].forEach((bx) => {
    const bogieFrame = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.34, COACH_W - 0.25), darkMetal);
    bogieFrame.position.set(bx, 0.66, 0);
    group.add(bogieFrame);
    [-1.1, 0, 1.1].forEach((wx) => {
      [-1.08, 1.08].forEach((wz) => {
        const wheel = new THREE.Mesh(wheelGeo, darkMetal);
        wheel.position.set(bx + wx, 0.48, wz);
        group.add(wheel);
      });
    });
  });

  const badge = makeLabelSprite(
    [`WAP-7 ENGINE`, `Train ${trainNumber}`],
    '#b91c1c',
    '#ffffff',
    '#fca5a5',
    260,
    96,
    3.1,
    1.12,
    maxAniso
  );
  badge.position.set(0, 5.45, 0);
  group.add(badge);

  return group;
}

// Build Composite LHB Coach with openable platform-side Entry Doors!
function buildExteriorCoach(
  slot: Train3DCoachSlot,
  isSelected: boolean,
  maxAniso: number
): THREE.Group {
  const group = new THREE.Group();
  const hasStudents = slot.passengers.length > 0;
  const pal = CLASS_LIVERY[slot.cls];

  const bodyColor = hasStudents ? pal.booked : pal.base;
  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: hasStudents ? 0.34 : 0.52,
    metalness: 0.22,
    emissive: isSelected ? pal.booked : hasStudents ? pal.booked : 0x000000,
    emissiveIntensity: isSelected ? 0.25 : hasStudents ? 0.08 : 0,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: isSelected ? 0xfacc15 : pal.accent,
    roughness: 0.35,
    metalness: 0.35,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: pal.roof, roughness: 0.5, metalness: 0.42 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.72 });
  const doorWarmMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: hasStudents ? 0.45 : 0.15,
    roughness: 0.4,
  });
  const windowMat = new THREE.MeshStandardMaterial({
    color: hasStudents ? 0x93c5fd : 0x1e293b,
    roughness: 0.14,
    metalness: 0.75,
    emissive: hasStudents ? 0x3b82f6 : 0x000000,
    emissiveIntensity: hasStudents ? 0.28 : 0,
  });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(COACH_LEN, 0.36, COACH_W - 0.14), darkMetal);
  chassis.position.y = 0.92;
  group.add(chassis);

  const eqBox = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.42, COACH_W - 0.7), darkMetal);
  eqBox.position.y = 0.62;
  group.add(eqBox);

  const body = new THREE.Mesh(new THREE.BoxGeometry(COACH_LEN, 2.38, COACH_W), bodyMat);
  body.position.y = 2.28;
  group.add(body);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(COACH_LEN + 0.02, 0.22, COACH_W + 0.04), stripeMat);
  stripe.position.y = 1.62;
  group.add(stripe);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(COACH_LEN - 0.1, 0.34, COACH_W - 0.32), roofMat);
  roof.position.y = 3.6;
  group.add(roof);

  // Platform-facing Entry Doors (at both ends of coach on +Z side, glowing warmly so traveler sees entry!)
  [-COACH_LEN / 2 + 0.85, COACH_LEN / 2 - 0.85].forEach((dx) => {
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.02, 0.1), darkMetal);
    doorFrame.position.set(dx, 2.08, COACH_W / 2 + 0.01);
    group.add(doorFrame);

    const doorInterior = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.88, 0.12), doorWarmMat);
    doorInterior.position.set(dx, 2.06, COACH_W / 2 + 0.02);
    group.add(doorInterior);

    // Metallic footboard step right at platform height
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.28), darkMetal);
    step.position.set(dx, 1.02, COACH_W / 2 + 0.12);
    group.add(step);
  });

  // Windows between the two end doors
  const winCount = slot.cls === 'SLR' ? 3 : 6;
  const winGeo = new THREE.BoxGeometry(1.05, 0.74, 0.08);
  const startX = -((winCount - 1) * 1.48) / 2;
  for (let i = 0; i < winCount; i++) {
    const wx = startX + i * 1.48;
    [-COACH_W / 2 - 0.01, COACH_W / 2 + 0.01].forEach((wz) => {
      const win = new THREE.Mesh(winGeo, windowMat);
      win.position.set(wx, 2.48, wz);
      group.add(win);
    });
  }

  // Vestibule gangways
  const vestGeo = new THREE.BoxGeometry(0.4, 2.1, 1.35);
  [-COACH_LEN / 2 - 0.16, COACH_LEN / 2 + 0.16].forEach((vx) => {
    const vest = new THREE.Mesh(vestGeo, darkMetal);
    vest.position.set(vx, 2.18, 0);
    group.add(vest);
  });

  // Bogies + wheels
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.15, 14);
  wheelGeo.rotateX(Math.PI / 2);
  [-4.1, 4.1].forEach((bx) => {
    const bogie = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.28, COACH_W - 0.3), darkMetal);
    bogie.position.set(bx, 0.64, 0);
    group.add(bogie);
    [-0.78, 0.78].forEach((wx) => {
      [-1.08, 1.08].forEach((wz) => {
        const wheel = new THREE.Mesh(wheelGeo, darkMetal);
        wheel.position.set(bx + wx, 0.45, wz);
        group.add(wheel);
      });
    });
  });

  if (isSelected) {
    const halo = new THREE.Mesh(
      new THREE.BoxGeometry(COACH_LEN + 0.2, 0.12, COACH_W + 0.24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    halo.position.y = 3.84;
    group.add(halo);
  }

  // Crisp Roof Coach Badge
  const badgeBg = isSelected
    ? '#0f172a'
    : hasStudents
    ? slot.cls === 'SL'
      ? '#2563eb'
      : slot.cls === '3A'
      ? '#0284c7'
      : slot.cls === '2A'
      ? '#9333ea'
      : '#059669'
    : '#334155';
  const badgeBorder = isSelected ? '#facc15' : hasStudents ? '#ffffff' : '#94a3b8';
  const lines = hasStudents ? [`${slot.label} · ${slot.passengers.length}`] : [slot.label];

  const sprite = makeLabelSprite(
    lines,
    badgeBg,
    '#ffffff',
    badgeBorder,
    220,
    84,
    hasStudents || isSelected ? 2.75 : 2.1,
    hasStudents || isSelected ? 1.02 : 0.78,
    maxAniso
  );
  sprite.position.set(0, isSelected ? 5.05 : 4.75, 0);
  group.add(sprite);

  return group;
}

interface InteriorSeatPlacement {
  seatNo: number;
  bayIndex: number;
  berthCode: string;
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  facingDir: number;
}

function computeCoachInteriorSeats(cls: Train3DCoachSlot['cls'], totalBerths: number): {
  bayCount: number;
  bayLength: number;
  coachLength: number;
  seats: InteriorSeatPlacement[];
} {
  const is2A = cls === '2A';
  const is1A = cls === '1A';
  const perBay = is1A ? 4 : is2A ? 6 : 8;
  const actualTotal = is1A ? 24 : is2A ? Math.min(totalBerths || 48, 54) : Math.max(totalBerths || 72, 64);
  const bayCount = Math.ceil(actualTotal / perBay);
  const bayLength = 3.2;
  const coachLength = bayCount * bayLength + 2.8;

  const seats: InteriorSeatPlacement[] = [];
  const startZ = -(bayCount * bayLength) / 2;

  for (let b = 0; b < bayCount; b++) {
    const bayCenterZ = startZ + b * bayLength + bayLength / 2;
    const zNear = bayCenterZ - 0.96;
    const zFar = bayCenterZ + 0.96;
    const baseSeat = b * perBay + 1;

    if (is1A) {
      const configs = [
        { offset: 0, code: 'LB', x: -0.95, y: 0.56, z: zNear, w: 1.85, d: 0.74, face: 1 },
        { offset: 1, code: 'UB', x: -0.95, y: 1.82, z: zNear, w: 1.85, d: 0.74, face: 1 },
        { offset: 2, code: 'LB', x: -0.95, y: 0.56, z: zFar, w: 1.85, d: 0.74, face: -1 },
        { offset: 3, code: 'UB', x: -0.95, y: 1.82, z: zFar, w: 1.85, d: 0.74, face: -1 },
      ];
      configs.forEach((c) => {
        const seatNo = baseSeat + c.offset;
        if (seatNo <= actualTotal) {
          seats.push({ seatNo, bayIndex: b, berthCode: c.code, x: c.x, y: c.y, z: c.z, w: c.w, d: c.d, facingDir: c.face });
        }
      });
    } else if (is2A) {
      const configs = [
        { offset: 0, code: 'LB', x: -0.96, y: 0.56, z: zNear, w: 1.86, d: 0.72, face: 1 },
        { offset: 1, code: 'UB', x: -0.96, y: 1.84, z: zNear, w: 1.86, d: 0.72, face: 1 },
        { offset: 2, code: 'LB', x: -0.96, y: 0.56, z: zFar, w: 1.86, d: 0.72, face: -1 },
        { offset: 3, code: 'UB', x: -0.96, y: 1.84, z: zFar, w: 1.86, d: 0.72, face: -1 },
        { offset: 4, code: 'SL', x: 1.44, y: 0.56, z: bayCenterZ, w: 0.68, d: 2.05, face: -2 },
        { offset: 5, code: 'SU', x: 1.44, y: 1.84, z: bayCenterZ, w: 0.68, d: 2.05, face: -2 },
      ];
      configs.forEach((c) => {
        const seatNo = baseSeat + c.offset;
        if (seatNo <= actualTotal) {
          seats.push({ seatNo, bayIndex: b, berthCode: c.code, x: c.x, y: c.y, z: c.z, w: c.w, d: c.d, facingDir: c.face });
        }
      });
    } else {
      const configs = [
        { offset: 0, code: 'LB', x: -0.96, y: 0.54, z: zNear, w: 1.86, d: 0.72, face: 1 },
        { offset: 1, code: 'MB', x: -0.96, y: 1.32, z: zNear, w: 1.86, d: 0.72, face: 1 },
        { offset: 2, code: 'UB', x: -0.96, y: 2.1, z: zNear, w: 1.86, d: 0.72, face: 1 },
        { offset: 3, code: 'LB', x: -0.96, y: 0.54, z: zFar, w: 1.86, d: 0.72, face: -1 },
        { offset: 4, code: 'MB', x: -0.96, y: 1.32, z: zFar, w: 1.86, d: 0.72, face: -1 },
        { offset: 5, code: 'UB', x: -0.96, y: 2.1, z: zFar, w: 1.86, d: 0.72, face: -1 },
        { offset: 6, code: 'SL', x: 1.44, y: 0.54, z: bayCenterZ, w: 0.68, d: 2.05, face: -2 },
        { offset: 7, code: 'SU', x: 1.44, y: 2.04, z: bayCenterZ, w: 0.68, d: 2.05, face: -2 },
      ];
      configs.forEach((c) => {
        const seatNo = baseSeat + c.offset;
        if (seatNo <= actualTotal) {
          seats.push({ seatNo, bayIndex: b, berthCode: c.code, x: c.x, y: c.y, z: c.z, w: c.w, d: c.d, facingDir: c.face });
        }
      });
    }
  }

  return { bayCount, bayLength, coachLength, seats };
}

export const Train3DViewer: React.FC<Train3DViewerProps> = ({
  trainNumber,
  trainName,
  stationName = 'SHORANUR JN · PF 1',
  slots,
  activeCoachCode,
  selectedPassengerId,
  onSelectCoach,
  onSelectPassenger,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const joystickBaseRef = useRef<HTMLDivElement | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('station-walk');
  const [cameraPov, setCameraPov] = useState<CameraPov>('third-person');
  const [nearbyCoachCode, setNearbyCoachCode] = useState<string>(activeCoachCode || 'S1');
  const [studentQuery, setStudentQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [hoveredInfo, setHoveredInfo] = useState<string | null>(null);
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [controlsCollapsed, setControlsCollapsed] = useState(false);

  // Refs synced with React state for zero-teardown WebGL loop
  const slotsRef = useRef(slots);
  slotsRef.current = slots;
  const activeCoachRef = useRef(activeCoachCode);
  activeCoachRef.current = activeCoachCode;
  const selectedPassengerIdRef = useRef(selectedPassengerId);
  selectedPassengerIdRef.current = selectedPassengerId;
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const cameraPovRef = useRef(cameraPov);
  cameraPovRef.current = cameraPov;
  const onSelectCoachRef = useRef(onSelectCoach);
  onSelectCoachRef.current = onSelectCoach;
  const onSelectPassengerRef = useRef(onSelectPassenger);
  onSelectPassengerRef.current = onSelectPassenger;

  // Player / Explorer physical state (position, yaw, pitch, movement input, walk animation phase)
  const playerRef = useRef({
    x: 0,
    y: PLATFORM_Y,
    z: PLATFORM_EDGE_Z + 2.4,
    yaw: Math.PI, // Facing the train (-Z) from platform (+Z)
    pitch: -0.06,
    walkPhase: 0,
    moveX: 0, // -1 left .. +1 right (strafe)
    moveY: 0, // -1 back .. +1 forward
    keys: new Set<string>(),
    buttonMove: { x: 0, y: 0 },
    joyMove: { x: 0, y: 0 },
    lookVelYaw: 0,
    lookVelPitch: 0,
    targetYaw: null as number | null,
    targetPitch: null as number | null,
    targetPos: null as { x: number; z: number } | null,
    interiorMinZ: -14,
    interiorMaxZ: 14,
    platformMinX: -140,
    platformMaxX: 140,
  });

  // Orbit mode transition target
  const orbitTransitionRef = useRef({
    active: false,
    pos: new THREE.Vector3(0, 14, 38),
    target: new THREE.Vector3(0, 2, 0),
  });

  const engineRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    exteriorGroup: THREE.Group;
    interiorGroup: THREE.Group;
    explorer: ExplorerRig;
    clickableMeshes: THREE.Object3D[];
    maxAniso: number;
    isSoftwareGl: boolean;
    wakeLoop: () => void;
    seatPosMap: Map<number, { bayIndex: number; pos: THREE.Vector3 }>;
    coachXMap: Map<string, number>;
    bayZList: number[];
  } | null>(null);

  const activeSlot = useMemo(
    () => slots.find((s) => s.code === activeCoachCode) || slots.find((s) => s.passengers.length > 0) || slots[0],
    [slots, activeCoachCode]
  );

  const nearbySlot = useMemo(
    () => slots.find((s) => s.code === nearbyCoachCode) || activeSlot,
    [slots, nearbyCoachCode, activeSlot]
  );

  const allTrainPassengers = useMemo(() => {
    const out: Array<Train3DPassenger & { coachCode: string; coachCls: string }> = [];
    for (const s of slots) {
      for (const p of s.passengers) {
        out.push({ ...p, coachCode: s.code, coachCls: s.cls });
      }
    }
    return out;
  }, [slots]);

  const filteredFinderPassengers = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    if (!q) return allTrainPassengers.slice(0, 12);
    return allTrainPassengers
      .filter((p) =>
        [p.student_name, p.passenger_name, p.coachCode, p.seat_number, p.pnr, p.district_name].some((v) =>
          String(v || '').toLowerCase().includes(q)
        )
      )
      .slice(0, 15);
  }, [allTrainPassengers, studentQuery]);

  const selectedPassengerObj = useMemo(
    () => allTrainPassengers.find((p) => p.id === selectedPassengerId) || null,
    [allTrainPassengers, selectedPassengerId]
  );

  const disposeGroupChildren = (grp: THREE.Group) => {
    while (grp.children.length > 0) {
      const child = grp.children[0];
      grp.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material?.dispose();
        } else if ((obj as THREE.Sprite).isSprite) {
          const s = obj as THREE.Sprite;
          s.material.map?.dispose();
          s.material.dispose();
        }
      });
    }
  };

  // Place explorer cleanly on Station Platform in front of a coach door
  const placeExplorerAtCoachOnPlatform = useCallback((coachCode: string) => {
    const eng = engineRef.current;
    if (!eng) return;
    const cx = eng.coachXMap.get(coachCode) ?? 0;
    const p = playerRef.current;
    p.x = cx + 2.4;
    p.y = PLATFORM_Y;
    p.z = PLATFORM_EDGE_Z + 2.6;
    p.yaw = Math.PI; // Looking directly at the train coach & its open doors
    p.pitch = 0.04;
    p.targetPos = null;
    p.targetYaw = null;
    p.targetPitch = null;
    setNearbyCoachCode(coachCode);
    eng.wakeLoop();
  }, []);

  // Place explorer inside coach aisle looking directly at a seat (or entrance bay)
  const placeExplorerInCoach = useCallback((seatNo?: number | null) => {
    const eng = engineRef.current;
    if (!eng) return;
    const p = playerRef.current;
    p.y = 0;

    if (seatNo && eng.seatPosMap.has(seatNo)) {
      const sp = eng.seatPosMap.get(seatNo)!.pos;
      p.x = 0.56;
      p.z = THREE.MathUtils.clamp(sp.z + 1.15, p.interiorMinZ + 0.6, p.interiorMaxZ - 0.6);
      const dx = sp.x - p.x;
      const dz = sp.z - p.z;
      const dy = sp.y + 0.38 - 1.52;
      const horiz = Math.max(0.25, Math.hypot(dx, dz));
      p.yaw = Math.atan2(dx, dz);
      p.pitch = THREE.MathUtils.clamp(Math.atan2(dy, horiz), -0.95, 0.95);
    } else {
      const firstZ = eng.bayZList[0] ?? -10;
      p.x = 0.56;
      p.z = firstZ - 1.2;
      p.yaw = 0; // Looking down the aisle (+Z)
      p.pitch = 0.02;
    }
    p.targetPos = null;
    p.targetYaw = null;
    p.targetPitch = null;
    eng.wakeLoop();
  }, []);

  // Build Full Train + Indian Railway Station Platform Exterior Scene
  const rebuildExteriorScene = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    disposeGroupChildren(eng.exteriorGroup);
    eng.coachXMap.clear();

    const list = slotsRef.current;
    const totalW = list.length * COACH_STEP;
    const startX = totalW / 2 - COACH_LEN / 2;
    playerRef.current.platformMinX = -totalW / 2 - 4;
    playerRef.current.platformMaxX = totalW / 2 + 4;

    // Ground meadow stretching into horizon fog
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(totalW + 260, 260),
      new THREE.MeshStandardMaterial({ color: 0x76b07c, roughness: 0.94, metalness: 0.0 })
    );
    ground.rotation.x = -Math.PI / 2;
    eng.exteriorGroup.add(ground);

    // Ballast bed
    const ballastTex = makeBallastTexture(eng.maxAniso);
    const ballast = new THREE.Mesh(
      new THREE.BoxGeometry(totalW + 140, 0.22, 5.2),
      new THREE.MeshStandardMaterial({ map: ballastTex, roughness: 0.92, metalness: 0.02 })
    );
    ballast.position.y = 0.11;
    eng.exteriorGroup.add(ballast);

    // Concrete sleepers (InstancedMesh)
    const sleeperCount = Math.floor((totalW + 110) / 1.15);
    const sleeperGeo = new THREE.BoxGeometry(0.28, 0.08, 3.05);
    const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88, metalness: 0.05 });
    const sleepers = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperCount);
    const dummy = new THREE.Object3D();
    const sStart = -(sleeperCount * 1.15) / 2;
    for (let i = 0; i < sleeperCount; i++) {
      dummy.position.set(sStart + i * 1.15, 0.24, 0);
      dummy.updateMatrix();
      sleepers.setMatrixAt(i, dummy.matrix);
    }
    sleepers.computeBoundingSphere();
    eng.exteriorGroup.add(sleepers);

    // Twin Steel Rails
    const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.28, metalness: 0.88 });
    [-1.08, 1.08].forEach((rz) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(totalW + 140, 0.1, 0.1), railMat);
      rail.position.set(0, 0.3, rz);
      eng.exteriorGroup.add(rail);
    });

    // === REALISTIC INDIAN RAILWAY STATION PLATFORM (+Z SIDE OF TRAIN) ===
    const platLen = totalW + 28;
    const platCenterZ = PLATFORM_EDGE_Z + PLATFORM_WIDTH / 2;
    const tileTex = makePlatformTileTexture(eng.maxAniso);

    // Platform Concrete Deck
    const platformBody = new THREE.Mesh(
      new THREE.BoxGeometry(platLen, PLATFORM_Y, PLATFORM_WIDTH),
      new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.85, metalness: 0.04 })
    );
    platformBody.position.set(0, PLATFORM_Y / 2, platCenterZ);
    eng.exteriorGroup.add(platformBody);

    // Bright Yellow Tactile Safety Line along the platform edge
    const safetyStrip = new THREE.Mesh(
      new THREE.BoxGeometry(platLen, 0.025, 0.24),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.65 })
    );
    safetyStrip.position.set(0, PLATFORM_Y + 0.015, PLATFORM_EDGE_Z + 0.42);
    eng.exteriorGroup.add(safetyStrip);

    // Station Overhead Shelter Canopy, Pillars, Lights, Benches & Classic Yellow Station Nameboards
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.68 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.35 });
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.6, metalness: 0.25 });
    const boardTex = makeStationBoardTexture(stationName, `TRAIN ${trainNumber} · PLATFORM 1`, eng.maxAniso);
    const boardMat = new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.42, metalness: 0.08 });
    const lightMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfffbeb,
      emissiveIntensity: 1.2,
    });

    // Long platform roof canopy
    const roofCanopy = new THREE.Mesh(new THREE.BoxGeometry(platLen - 14, 0.16, PLATFORM_WIDTH - 1.2), canopyMat);
    roofCanopy.position.set(0, PLATFORM_Y + 4.35, platCenterZ + 0.65);
    roofCanopy.rotation.x = 0.04;
    eng.exteriorGroup.add(roofCanopy);

    // Pillars, lights, benches & yellow station boards every 18m
    const pillarStep = 18;
    const pCount = Math.floor((platLen - 20) / pillarStep);
    for (let i = 0; i <= pCount; i++) {
      const px = -(pCount * pillarStep) / 2 + i * pillarStep;
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.35, 10), pillarMat);
      pillar.position.set(px, PLATFORM_Y + 2.18, platCenterZ + 1.85);
      eng.exteriorGroup.add(pillar);

      // Platform canopy lamp
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.24), lightMat);
      lamp.position.set(px, PLATFORM_Y + 4.2, platCenterZ - 0.8);
      eng.exteriorGroup.add(lamp);

      // Waiting bench
      if (i % 2 === 0) {
        const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.09, 0.52), benchMat);
        benchSeat.position.set(px + 3.2, PLATFORM_Y + 0.48, platCenterZ + 2.2);
        eng.exteriorGroup.add(benchSeat);
        const benchBack = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 0.08), benchMat);
        benchBack.position.set(px + 3.2, PLATFORM_Y + 0.76, platCenterZ + 2.42);
        eng.exteriorGroup.add(benchBack);
      }

      // Classic Indian Railways Yellow Station Board every 3rd pillar
      if (i % 3 === 1) {
        const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.3, 8), pillarMat);
        postL.position.set(px - 1.35, PLATFORM_Y + 1.15, platCenterZ + 2.65);
        const postR = postL.clone();
        postR.position.x = px + 1.35;
        const board = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.05, 0.12), boardMat);
        board.position.set(px, PLATFORM_Y + 2.05, platCenterZ + 2.65);
        eng.exteriorGroup.add(postL, postR, board);
      }
    }

    // Back station boundary railing/wall
    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(platLen, 1.35, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.82 })
    );
    backWall.position.set(0, PLATFORM_Y + 0.68, PLATFORM_EDGE_Z + PLATFORM_WIDTH - 0.12);
    eng.exteriorGroup.add(backWall);

    // Overhead OHE electric masts on far track side (-Z)
    const mastCount = Math.floor((totalW + 80) / 26);
    const mStart = -(mastCount * 26) / 2;
    for (let i = 0; i <= mastCount; i++) {
      const mx = mStart + i * 26;
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.22, 6.2, 0.22), pillarMat);
      pole.position.set(mx, 3.1, -3.35);
      eng.exteriorGroup.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 3.6), pillarMat);
      arm.position.set(mx, 5.15, -1.65);
      eng.exteriorGroup.add(arm);
    }
    const catenary = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, totalW + 120, 6),
      new THREE.MeshBasicMaterial({ color: 0x334155 })
    );
    catenary.rotation.z = Math.PI / 2;
    catenary.position.set(0, 4.95, 0);
    eng.exteriorGroup.add(catenary);

    // Build Engine + All Coaches + Overhead Platform Digital Coach Position Indicators
    const clickables: THREE.Object3D[] = [];
    list.forEach((slot, idx) => {
      const x = startX - idx * COACH_STEP;
      eng.coachXMap.set(slot.code, x);

      const isSelected = slot.code === activeCoachRef.current;
      const coachGroup =
        slot.cls === 'LOCO'
          ? buildLocomotive(trainNumber, eng.maxAniso)
          : buildExteriorCoach(slot, isSelected, eng.maxAniso);

      coachGroup.position.set(x, 0.1, 0);

      // Platform Digital LED Coach Position Board hanging from canopy directly opposite each coach!
      if (slot.cls !== 'LOCO') {
        const hasBooked = slot.passengers.length > 0;
        const ledSprite = makeLabelSprite(
          hasBooked ? [`${slot.label}`, `${slot.passengers.length} Students`] : [slot.label],
          hasBooked ? '#059669' : '#0f172a',
          hasBooked ? '#ffffff' : '#facc15',
          hasBooked ? '#a7f3d0' : '#475569',
          200,
          82,
          1.45,
          0.6,
          eng.maxAniso
        );
        ledSprite.position.set(x, PLATFORM_Y + 3.55, PLATFORM_EDGE_Z + 1.55);
        eng.exteriorGroup.add(ledSprite);
      }

      // Simplified raycast hitbox for snappy clicking
      const hitbox = new THREE.Mesh(
        new THREE.BoxGeometry(COACH_LEN + 0.4, COACH_H + 1.4, COACH_W + 0.7),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitbox.position.set(0, 2.4, 0);
      hitbox.userData = {
        kind: 'coach',
        coachCode: slot.code,
        label:
          slot.cls === 'LOCO'
            ? `WAP-7 Engine · Train ${trainNumber}`
            : `Coach ${slot.label} (${CLASS_LIVERY[slot.cls].name}) · Click to Enter`,
      };
      coachGroup.add(hitbox);
      clickables.push(hitbox);

      eng.exteriorGroup.add(coachGroup);
    });

    if (viewModeRef.current !== 'coach-walk') {
      eng.clickableMeshes = clickables;
    }
  }, [trainNumber, stationName]);

  // Build Detailed Walk-Inside Coach Interior Scene
  const rebuildInteriorScene = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    disposeGroupChildren(eng.interiorGroup);
    eng.seatPosMap.clear();
    eng.bayZList = [];

    const slot =
      slotsRef.current.find((s) => s.code === activeCoachRef.current) ||
      slotsRef.current.find((s) => s.passengers.length > 0) ||
      slotsRef.current[0];
    if (!slot) return;

    const isAC = slot.cls === '1A' || slot.cls === '2A' || slot.cls === '3A';
    const isNonSleeper = slot.cls === 'LOCO' || slot.cls === 'SLR' || slot.cls === 'PC' || slot.cls === 'GS';
    const layout = computeCoachInteriorSeats(isNonSleeper ? 'SL' : slot.cls, isNonSleeper ? 32 : slot.totalBerths);

    const coachW = 3.85;
    const coachH = 2.95;
    const len = layout.coachLength;

    playerRef.current.interiorMinZ = -len / 2 + 1.0;
    playerRef.current.interiorMaxZ = len / 2 - 1.0;

    const floorTex = makeFloorTexture(eng.maxAniso);
    const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78, metalness: 0.08 });
    const wallMat = new THREE.MeshStandardMaterial({ color: isAC ? 0xf1ece1 : 0xe8eef2, roughness: 0.72, metalness: 0.05 });
    const ceilingMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65, metalness: 0.05 });
    const partitionMat = new THREE.MeshStandardMaterial({ color: isAC ? 0xd6cfc2 : 0xcbd5e1, roughness: 0.65, metalness: 0.1 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.26, metalness: 0.85 });
    const windowGlassMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.32,
      roughness: 0.12,
      metalness: 0.25,
    });
    const tubeLightMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfffbeb,
      emissiveIntensity: 1.3,
      roughness: 0.2,
    });

    const emptyBerthColor = slot.cls === '2A' ? 0x1e3a5f : slot.cls === '3A' ? 0x1e40af : slot.cls === '1A' ? 0x7f1d1d : 0x164e3f;
    const emptyBerthMat = new THREE.MeshStandardMaterial({ color: emptyBerthColor, roughness: 0.75, metalness: 0.04 });
    const bookedBerthMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      roughness: 0.55,
      metalness: 0.06,
      emissive: 0xc2410c,
      emissiveIntensity: 0.16,
    });
    const selectedBerthMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      roughness: 0.45,
      metalness: 0.08,
      emissive: 0x059669,
      emissiveIntensity: 0.32,
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.65 });

    // Shell
    const floor = new THREE.Mesh(new THREE.BoxGeometry(coachW, 0.12, len), floorMat);
    floor.position.y = -0.06;
    eng.interiorGroup.add(floor);

    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(coachW, 0.12, len), ceilingMat);
    ceiling.position.y = coachH + 0.06;
    eng.interiorGroup.add(ceiling);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, coachH, len), wallMat);
    leftWall.position.set(-coachW / 2 - 0.06, coachH / 2, 0);
    eng.interiorGroup.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, coachH, len), wallMat);
    rightWall.position.set(coachW / 2 + 0.06, coachH / 2, 0);
    eng.interiorGroup.add(rightWall);

    // End Doors (clickable Exit to Platform!)
    const clickables: THREE.Object3D[] = [];
    [-len / 2, len / 2].forEach((ez) => {
      const endWall = new THREE.Mesh(new THREE.BoxGeometry(coachW, coachH, 0.14), partitionMat);
      endWall.position.set(0, coachH / 2, ez);
      eng.interiorGroup.add(endWall);

      const door = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.15, 0.18), steelMat);
      door.position.set(0.55, 1.08, ez);
      door.userData = { kind: 'exit-door', label: 'Platform par bahar niklo' };
      eng.interiorGroup.add(door);
      clickables.push(door);

      const exitSign = makeLabelSprite(['EXIT → PLATFORM'], '#0f172a', '#fde047', '#facc15', 240, 64, 0.9, 0.25, eng.maxAniso);
      exitSign.position.set(0.55, 2.38, ez + (ez < 0 ? 0.2 : -0.2));
      eng.interiorGroup.add(exitSign);
    });

    // Corridor aisle runner
    const runner = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, len - 0.8),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 })
    );
    runner.rotation.x = -Math.PI / 2;
    runner.position.set(0.55, 0.015, 0);
    eng.interiorGroup.add(runner);

    // Bay partitions, windows, ceiling lights, fans & Bay labels
    const startZ = -(layout.bayCount * layout.bayLength) / 2;
    for (let b = 0; b <= layout.bayCount; b++) {
      const pz = startZ + b * layout.bayLength;
      const leftDiv = new THREE.Mesh(new THREE.BoxGeometry(1.94, coachH - 0.08, 0.09), partitionMat);
      leftDiv.position.set(-0.96, coachH / 2, pz);
      eng.interiorGroup.add(leftDiv);

      const rightDiv = new THREE.Mesh(new THREE.BoxGeometry(0.76, coachH - 0.08, 0.09), partitionMat);
      rightDiv.position.set(1.5, coachH / 2, pz);
      eng.interiorGroup.add(rightDiv);

      if (b < layout.bayCount) {
        const bz = pz + layout.bayLength / 2;
        eng.bayZList.push(bz);

        const lWin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.18, 1.95), windowGlassMat);
        lWin.position.set(-coachW / 2 + 0.02, 1.48, bz);
        eng.interiorGroup.add(lWin);

        const rWin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.18, 1.95), windowGlassMat);
        rWin.position.set(coachW / 2 - 0.02, 1.48, bz);
        eng.interiorGroup.add(rWin);

        if (!isAC) {
          for (let bar = 0; bar < 3; bar++) {
            const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.025, 1.96), steelMat);
            hBar.position.set(-coachW / 2 + 0.05, 1.18 + bar * 0.28, bz);
            eng.interiorGroup.add(hBar);
          }
        }

        const lightTube = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 1.1), tubeLightMat);
        lightTube.position.set(0.52, coachH - 0.05, bz);
        eng.interiorGroup.add(lightTube);

        const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 14), steelMat);
        fan.position.set(-0.92, coachH - 0.08, bz);
        eng.interiorGroup.add(fan);

        const bayLabel = makeLabelSprite([`Bay ${b + 1}`], '#0f172a', '#e2e8f0', '#475569', 140, 54, 0.62, 0.24, eng.maxAniso);
        bayLabel.position.set(0.54, coachH - 0.28, bz);
        eng.interiorGroup.add(bayLabel);
      }
    }

    const passengerBySeat = new Map<number, Train3DPassenger>();
    for (const p of slot.passengers) {
      if (p.seat_number) passengerBySeat.set(Number(p.seat_number), p);
    }

    // Build Berths + Seated 3D Students + Nametags
    layout.seats.forEach((seat) => {
      const occ = passengerBySeat.get(seat.seatNo) || null;
      const isSelectedSeat = Boolean(occ && occ.id === selectedPassengerIdRef.current);

      const berthGroup = new THREE.Group();
      berthGroup.position.set(seat.x, seat.y, seat.z);

      const frame = new THREE.Mesh(new THREE.BoxGeometry(seat.w, 0.06, seat.d), frameMat);
      frame.position.y = -0.04;
      berthGroup.add(frame);

      const cushionMat = isSelectedSeat ? selectedBerthMat : occ ? bookedBerthMat : emptyBerthMat;
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(seat.w - 0.04, 0.13, seat.d - 0.04), cushionMat);
      cushion.position.y = 0.05;
      cushion.userData = {
        kind: 'seat',
        seatNo: seat.seatNo,
        berthCode: seat.berthCode,
        passenger: occ,
        label: occ
          ? `Seat #${seat.seatNo} (${seat.berthCode}) · ${occ.student_name || occ.passenger_name}`
          : `Seat #${seat.seatNo} (${seat.berthCode}) · Empty`,
      };
      berthGroup.add(cushion);
      clickables.push(cushion);

      if (seat.berthCode === 'LB' || seat.berthCode === 'SL') {
        const legGeo = new THREE.BoxGeometry(0.06, seat.y, 0.06);
        [-seat.w / 2 + 0.12, seat.w / 2 - 0.12].forEach((lx) => {
          const leg = new THREE.Mesh(legGeo, frameMat);
          leg.position.set(lx, -seat.y / 2, 0);
          berthGroup.add(leg);
        });
      }

      const shortName = occ ? (occ.student_name || occ.passenger_name).split(' ').slice(0, 2).join(' ') : '';
      const numBadge = makeLabelSprite(
        occ ? [`#${seat.seatNo} ${seat.berthCode}`, shortName] : [`${seat.seatNo}`],
        isSelectedSeat ? '#059669' : occ ? '#ea580c' : 'rgba(255,255,255,0.92)',
        occ ? '#ffffff' : '#0f172a',
        isSelectedSeat ? '#a7f3d0' : occ ? '#fed7aa' : '#cbd5e1',
        occ ? 240 : 112,
        occ ? 92 : 92,
        occ ? 0.88 : 0.34,
        occ ? 0.34 : 0.28,
        eng.maxAniso
      );
      const badgeX = seat.facingDir === -2 ? -0.38 : seat.w / 2 - 0.22;
      numBadge.position.set(badgeX, occ ? 0.86 : 0.25, 0);
      berthGroup.add(numBadge);

      if (occ) {
        const shirtColor = SHIRT_PALETTE[(occ.id || seat.seatNo) % SHIRT_PALETTE.length];
        const student3D = createSeatedStudentAvatar(shirtColor, isSelectedSeat);
        student3D.position.set(seat.facingDir === -2 ? 0 : 0.15, 0.12, 0);
        if (seat.facingDir === -1) student3D.rotation.y = Math.PI;
        else if (seat.facingDir === -2) student3D.rotation.y = -Math.PI / 2;

        student3D.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            child.userData = cushion.userData;
            clickables.push(child);
          }
        });
        berthGroup.add(student3D);
      }

      eng.interiorGroup.add(berthGroup);
      eng.seatPosMap.set(seat.seatNo, { bayIndex: seat.bayIndex, pos: new THREE.Vector3(seat.x, seat.y, seat.z) });
    });

    if (viewModeRef.current === 'coach-walk') {
      eng.clickableMeshes = clickables;
    }
  }, []);

  // Initialize Three.js WebGLRenderer ONCE on mount
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 480;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xc7dcf0);
    scene.fog = new THREE.Fog(0xc7dcf0, 65, 225);

    const camera = new THREE.PerspectiveCamera(56, width / height, 0.08, 420);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = false;
    container.appendChild(renderer.domElement);

    // Studio reflection environment map
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // Warm/cool daylight lighting rig + corridor point light
    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x4b6b50, 0.98));
    const sunLight = new THREE.DirectionalLight(0xfff4e0, 1.55);
    sunLight.position.set(35, 55, 42);
    scene.add(sunLight);
    const rimLight = new THREE.DirectionalLight(0xbfdbfe, 0.52);
    rimLight.position.set(-40, 22, -30);
    scene.add(rimLight);
    const interiorLight = new THREE.PointLight(0xfff7ed, 1.35, 24, 1.2);
    scene.add(interiorLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 8;
    controls.maxDistance = 125;
    controls.enabled = false; // Enabled only in 'train-orbit' mode

    controls.addEventListener('start', () => {
      orbitTransitionRef.current.active = false;
    });

    const exteriorGroup = new THREE.Group();
    const interiorGroup = new THREE.Group();
    interiorGroup.visible = false;
    scene.add(exteriorGroup);
    scene.add(interiorGroup);

    // Walkable 3D Explorer Character ("Admi")
    const explorer = createWalkableExplorerCharacter();
    scene.add(explorer.root);

    const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);

    // Smart paced render loop (idle sleeps; wakes immediately on input/motion; uses afterDraw on software WebGL)
    let frameId = 0;
    let running = false;
    let lastTime = performance.now();
    let lastNearbyCheck = 0;

    function afterDraw(cb: () => void) {
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) frameId = window.setTimeout(poll, 6);
          else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 6);
      } catch {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function stepFrame() {
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.08);
      lastTime = now;

      const mode = viewModeRef.current;
      const p = playerRef.current;
      let needsAnotherFrame = false;

      if (mode === 'train-orbit') {
        explorer.root.visible = false;
        interiorLight.visible = false;
        const tr = orbitTransitionRef.current;
        if (tr.active) {
          if (isSoftwareGl) {
            camera.position.copy(tr.pos);
            controls.target.copy(tr.target);
            tr.active = false;
          } else {
            camera.position.x = THREE.MathUtils.damp(camera.position.x, tr.pos.x, 7.5, dt);
            camera.position.y = THREE.MathUtils.damp(camera.position.y, tr.pos.y, 7.5, dt);
            camera.position.z = THREE.MathUtils.damp(camera.position.z, tr.pos.z, 7.5, dt);
            controls.target.x = THREE.MathUtils.damp(controls.target.x, tr.target.x, 7.5, dt);
            controls.target.y = THREE.MathUtils.damp(controls.target.y, tr.target.y, 7.5, dt);
            controls.target.z = THREE.MathUtils.damp(controls.target.z, tr.target.z, 7.5, dt);
            if (camera.position.distanceTo(tr.pos) < 0.05 && controls.target.distanceTo(tr.target) < 0.05) {
              tr.active = false;
            } else {
              needsAnotherFrame = true;
            }
          }
        }
        controls.update();
      } else {
        // === WALKABLE CHARACTER MODE (Station Platform OR Coach Interior) ===
        const pov = cameraPovRef.current;
        explorer.root.visible = pov === 'third-person';
        interiorLight.visible = mode === 'coach-walk';

        // Gather combined input from Keyboard + Virtual Joystick + On-Screen Buttons
        let inFwd = p.joyMove.y + p.buttonMove.y;
        let inStrafe = p.joyMove.x + p.buttonMove.x;
        if (p.keys.has('KeyW') || p.keys.has('ArrowUp')) inFwd += 1;
        if (p.keys.has('KeyS') || p.keys.has('ArrowDown')) inFwd -= 1;
        if (p.keys.has('KeyD') || p.keys.has('ArrowRight')) inStrafe += 1;
        if (p.keys.has('KeyA') || p.keys.has('ArrowLeft')) inStrafe -= 1;

        inFwd = THREE.MathUtils.clamp(inFwd, -1, 1);
        inStrafe = THREE.MathUtils.clamp(inStrafe, -1, 1);

        // Smooth button look (Upar / Niche / Left / Right hold buttons)
        if (Math.abs(p.lookVelYaw) > 0.001 || Math.abs(p.lookVelPitch) > 0.001) {
          p.yaw += p.lookVelYaw * dt;
          p.pitch = THREE.MathUtils.clamp(p.pitch + p.lookVelPitch * dt, -1.08, 1.08);
          p.targetYaw = null;
          p.targetPitch = null;
          needsAnotherFrame = true;
        }

        // Smooth snap look preset (e.g. Upar, Niche, Left, Right quick tap)
        if (p.targetYaw !== null) {
          const diff = Math.atan2(Math.sin(p.targetYaw - p.yaw), Math.cos(p.targetYaw - p.yaw));
          if (Math.abs(diff) < 0.015) {
            p.yaw = p.targetYaw;
            p.targetYaw = null;
          } else {
            p.yaw += diff * Math.min(1, dt * 10);
            needsAnotherFrame = true;
          }
        }
        if (p.targetPitch !== null) {
          const dp = p.targetPitch - p.pitch;
          if (Math.abs(dp) < 0.015) {
            p.pitch = p.targetPitch;
            p.targetPitch = null;
          } else {
            p.pitch += dp * Math.min(1, dt * 10);
            needsAnotherFrame = true;
          }
        }

        const speed = mode === 'station-walk' ? 6.2 : 3.1;
        const moving = Math.hypot(inFwd, inStrafe) > 0.04;

        if (moving) {
          needsAnotherFrame = true;
          const sinY = Math.sin(p.yaw);
          const cosY = Math.cos(p.yaw);
          // Forward vector in world XZ: (sinY, cosY); Right vector: (-cosY, sinY)
          const dx = (sinY * inFwd - cosY * inStrafe) * speed * dt;
          const dz = (cosY * inFwd + sinY * inStrafe) * speed * dt;
          p.x += dx;
          p.z += dz;

          // Clamp to valid walkable bounds (platform deck OR coach corridor)
          if (mode === 'station-walk') {
            p.x = THREE.MathUtils.clamp(p.x, p.platformMinX, p.platformMaxX);
            p.z = THREE.MathUtils.clamp(p.z, PLATFORM_EDGE_Z + 0.55, PLATFORM_EDGE_Z + PLATFORM_WIDTH - 0.85);
            p.y = PLATFORM_Y;
          } else {
            p.x = THREE.MathUtils.clamp(p.x, 0.16, 0.94);
            p.z = THREE.MathUtils.clamp(p.z, p.interiorMinZ, p.interiorMaxZ);
            p.y = 0;
          }

          // Animate legs, arms & gentle head bob while walking
          p.walkPhase += dt * (mode === 'station-walk' ? 11.5 : 8.5);
          const swing = Math.sin(p.walkPhase) * 0.55;
          explorer.leftLeg.rotation.x = swing;
          explorer.rightLeg.rotation.x = -swing;
          explorer.leftArm.rotation.x = -swing * 0.7;
          explorer.rightArm.rotation.x = swing * 0.7;
          explorer.body.position.y = Math.abs(Math.cos(p.walkPhase)) * 0.045;
        } else {
          // Relax limbs back to standing pose smoothly
          explorer.leftLeg.rotation.x = THREE.MathUtils.damp(explorer.leftLeg.rotation.x, 0, 12, dt);
          explorer.rightLeg.rotation.x = THREE.MathUtils.damp(explorer.rightLeg.rotation.x, 0, 12, dt);
          explorer.leftArm.rotation.x = THREE.MathUtils.damp(explorer.leftArm.rotation.x, 0, 12, dt);
          explorer.rightArm.rotation.x = THREE.MathUtils.damp(explorer.rightArm.rotation.x, 0, 12, dt);
          explorer.body.position.y = THREE.MathUtils.damp(explorer.body.position.y, 0, 12, dt);
        }

        // Update 3D Character transform
        explorer.root.position.set(p.x, p.y, p.z);
        explorer.root.rotation.y = p.yaw;

        // Compute Camera Position & Look Target (Supports Upar, Niche, Left, Right 360°!)
        const eyeY = p.y + 1.54;
        const lookDirX = Math.sin(p.yaw) * Math.cos(p.pitch);
        const lookDirY = Math.sin(p.pitch);
        const lookDirZ = Math.cos(p.yaw) * Math.cos(p.pitch);

        if (pov === 'first-person') {
          camera.position.set(p.x, eyeY, p.z);
          _vecA.set(p.x + lookDirX * 4, eyeY + lookDirY * 4, p.z + lookDirZ * 4);
          camera.lookAt(_vecA);
        } else {
          // 3rd-person over-the-shoulder mobile game camera (closer inside coach so walls never clip!)
          const backDist = mode === 'station-walk' ? 3.2 : 1.15;
          const upOffset = mode === 'station-walk' ? 0.65 : 0.34;
          const camX = p.x - Math.sin(p.yaw) * backDist;
          const camZ = p.z - Math.cos(p.yaw) * backDist;
          const camY = THREE.MathUtils.clamp(eyeY + upOffset - lookDirY * 0.65, p.y + 0.55, mode === 'coach-walk' ? 2.68 : p.y + 4.5);

          camera.position.set(
            mode === 'coach-walk' ? THREE.MathUtils.clamp(camX, -1.6, 1.65) : camX,
            camY,
            mode === 'coach-walk' ? THREE.MathUtils.clamp(camZ, p.interiorMinZ - 0.6, p.interiorMaxZ + 0.6) : camZ
          );
          _vecB.set(p.x + lookDirX * 4.5, eyeY + lookDirY * 4.5, p.z + lookDirZ * 4.5);
          camera.lookAt(_vecB);
        }

        if (mode === 'coach-walk') {
          interiorLight.position.set(0.45, 2.55, p.z);
        }

        // Detect nearest coach while walking on Station Platform
        if (mode === 'station-walk' && now - lastNearbyCheck > 200) {
          lastNearbyCheck = now;
          const eng = engineRef.current;
          if (eng) {
            let bestCode = activeCoachRef.current;
            let bestDist = Infinity;
            for (const [code, cx] of eng.coachXMap.entries()) {
              const d = Math.abs(cx - p.x);
              if (d < bestDist) {
                bestDist = d;
                bestCode = code;
              }
            }
            setNearbyCoachCode((prev) => (prev === bestCode ? prev : bestCode));
          }
        }
      }

      renderer.render(scene, camera);

      if (needsAnotherFrame) {
        if (isSoftwareGl) afterDraw(stepFrame);
        else frameId = requestAnimationFrame(stepFrame);
      } else {
        running = false;
      }
    }

    function wakeLoop() {
      if (running) return;
      running = true;
      lastTime = performance.now();
      frameId = requestAnimationFrame(stepFrame);
    }

    controls.addEventListener('change', () => {
      if (viewModeRef.current === 'train-orbit') wakeLoop();
    });

    engineRef.current = {
      scene,
      camera,
      renderer,
      controls,
      exteriorGroup,
      interiorGroup,
      explorer,
      clickableMeshes: [],
      maxAniso,
      isSoftwareGl,
      wakeLoop,
      seatPosMap: new Map(),
      coachXMap: new Map(),
      bayZList: [],
    };

    // Touch / Mouse Drag to Look Around (Upar / Niche / Left / Right) + Tap to Click Coach or Seated Student
    const raycaster = new THREE.Raycaster();
    let lookPointerId: number | null = null;
    let downPos = { x: 0, y: 0 };
    let prevPos = { x: 0, y: 0 };
    let lastHoverTs = 0;

    const getCanvasNDC = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _rayMouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _rayMouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
      prevPos = { x: e.clientX, y: e.clientY };
      if (viewModeRef.current !== 'train-orbit') {
        lookPointerId = e.pointerId;
        renderer.domElement.setPointerCapture(e.pointerId);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (viewModeRef.current !== 'train-orbit' && lookPointerId === e.pointerId) {
        const dx = e.clientX - prevPos.x;
        const dy = e.clientY - prevPos.y;
        prevPos = { x: e.clientX, y: e.clientY };

        const p = playerRef.current;
        const sensitivity = 0.0062;
        p.yaw -= dx * sensitivity;
        p.pitch = THREE.MathUtils.clamp(p.pitch - dy * sensitivity, -1.1, 1.1);
        p.targetYaw = null;
        p.targetPitch = null;
        wakeLoop();
        return;
      }

      // Throttled hover tooltip on desktop
      const now = performance.now();
      if (now - lastHoverTs < 75) return;
      lastHoverTs = now;
      const eng = engineRef.current;
      if (!eng) return;
      getCanvasNDC(e.clientX, e.clientY);
      raycaster.setFromCamera(_rayMouse, camera);
      const hits = raycaster.intersectObjects(eng.clickableMeshes, false);
      if (hits.length > 0 && hits[0].object.userData?.label) {
        renderer.domElement.style.cursor = 'pointer';
        setHoveredInfo(String(hits[0].object.userData.label));
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoveredInfo(null);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (lookPointerId === e.pointerId) {
        try {
          renderer.domElement.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        lookPointerId = null;
      }

      const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (dist > 10) return; // Dragged to look around

      const eng = engineRef.current;
      if (!eng) return;
      getCanvasNDC(e.clientX, e.clientY);
      raycaster.setFromCamera(_rayMouse, camera);
      const hits = raycaster.intersectObjects(eng.clickableMeshes, false);
      if (hits.length === 0) return;

      const data = hits[0].object.userData;
      if (data.kind === 'coach' && data.coachCode) {
        onSelectCoachRef.current(data.coachCode);
        if (data.coachCode !== 'ENGINE') {
          setViewMode('coach-walk');
        }
      } else if (data.kind === 'seat' && data.passenger) {
        onSelectPassengerRef.current(data.passenger as Train3DPassenger);
      } else if (data.kind === 'exit-door') {
        setViewMode('station-walk');
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);

    // Keyboard WASD / Arrow movement support
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        playerRef.current.keys.add(e.code);
        wakeLoop();
      } else if (e.code === 'Escape' && viewModeRef.current === 'coach-walk') {
        setViewMode('station-walk');
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      playerRef.current.keys.delete(e.code);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth || 320;
      const h = container.clientHeight || 360;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      wakeLoop();
    });
    resizeObserver.observe(container);

    rebuildExteriorScene();
    placeExplorerAtCoachOnPlatform(activeCoachRef.current);
    wakeLoop();

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      controls.dispose();
      disposeGroupChildren(exteriorGroup);
      disposeGroupChildren(interiorGroup);
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      engineRef.current = null;
    };
  }, [rebuildExteriorScene, placeExplorerAtCoachOnPlatform]);

  // Synchronize scene & character placement whenever mode, active coach, or selected student updates
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    if (viewMode === 'coach-walk') {
      eng.exteriorGroup.visible = false;
      eng.interiorGroup.visible = true;
      eng.controls.enabled = false;
      eng.scene.background = new THREE.Color(0x0f172a);
      eng.scene.fog = new THREE.Fog(0x0f172a, 18, 48);

      rebuildInteriorScene();
      const selInCoach = activeSlot?.passengers.find((p) => p.id === selectedPassengerId);
      placeExplorerInCoach(selInCoach?.seat_number ?? activeSlot?.passengers[0]?.seat_number ?? null);
    } else if (viewMode === 'station-walk') {
      eng.exteriorGroup.visible = true;
      eng.interiorGroup.visible = false;
      eng.controls.enabled = false;
      eng.scene.background = new THREE.Color(0xc7dcf0);
      eng.scene.fog = new THREE.Fog(0xc7dcf0, 65, 225);

      rebuildExteriorScene();
      placeExplorerAtCoachOnPlatform(activeCoachCode);
    } else {
      // Full Train 3D Orbit Mode
      eng.exteriorGroup.visible = true;
      eng.interiorGroup.visible = false;
      eng.controls.enabled = true;
      eng.scene.background = new THREE.Color(0xc7dcf0);
      eng.scene.fog = new THREE.Fog(0xc7dcf0, 65, 225);

      rebuildExteriorScene();
      const cx = eng.coachXMap.get(activeCoachCode) ?? 0;
      orbitTransitionRef.current.pos.set(cx + 8, 12, 26);
      orbitTransitionRef.current.target.set(cx, 2.2, 0);
      orbitTransitionRef.current.active = true;
      eng.wakeLoop();
    }
  }, [
    slots,
    activeCoachCode,
    selectedPassengerId,
    viewMode,
    activeSlot,
    rebuildExteriorScene,
    rebuildInteriorScene,
    placeExplorerAtCoachOnPlatform,
    placeExplorerInCoach,
  ]);

  // Wake renderer when POV switches (1st-person <-> 3rd-person)
  useEffect(() => {
    engineRef.current?.wakeLoop();
  }, [cameraPov]);

  // Virtual Mobile Thumb Joystick Handlers
  const joyPointerIdRef = useRef<number | null>(null);
  const updateJoystickFromPoint = (clientX: number, clientY: number) => {
    const base = joystickBaseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    const rawX = clientX - cx;
    const rawY = clientY - cy;
    const dist = Math.hypot(rawX, rawY);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(rawY, rawX);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;

    setJoyKnob({ x: kx, y: ky });
    playerRef.current.joyMove.x = kx / maxR;
    playerRef.current.joyMove.y = -ky / maxR; // Up on joystick = walk forward
    engineRef.current?.wakeLoop();
  };

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    joyPointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateJoystickFromPoint(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoystickFromPoint(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    joyPointerIdRef.current = null;
    setJoyKnob({ x: 0, y: 0 });
    playerRef.current.joyMove.x = 0;
    playerRef.current.joyMove.y = 0;
  };

  // Hold-to-look buttons (Upar, Niche, Left, Right) for effortless one-thumb mobile inspection
  const startLookHold = (yawSpeed: number, pitchSpeed: number) => {
    playerRef.current.lookVelYaw = yawSpeed;
    playerRef.current.lookVelPitch = pitchSpeed;
    engineRef.current?.wakeLoop();
  };
  const stopLookHold = () => {
    playerRef.current.lookVelYaw = 0;
    playerRef.current.lookVelPitch = 0;
  };

  const handleSelectStudentFromFinder = (p: Train3DPassenger & { coachCode: string }) => {
    setSearchOpen(false);
    setStudentQuery('');
    onSelectCoach(p.coachCode);
    onSelectPassenger(p);
    setViewMode('coach-walk');
  };

  const enterCoachNow = (code: string) => {
    if (code === 'ENGINE') return;
    onSelectCoach(code);
    setViewMode('coach-walk');
  };

  const isWalking = viewMode === 'station-walk' || viewMode === 'coach-walk';

  return (
    <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
      {/* Top Bar: Title + Mode Switcher + "Apna naam chunein" Finder */}
      <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
              {trainNumber} {trainName} · 3D Station &amp; Coach Walk
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {viewMode === 'station-walk'
                ? 'Station par chal kar train dekhein · Screen drag karke Upar/Niche/Left/Right dekhein · Kisi bhi dabbe me Entry karein'
                : viewMode === 'coach-walk'
                ? `Coach ${activeSlot?.label || ''} ke andar chal rahe hain · Joystick se chalein aur Upar/Niche/Side dekh kar student par click karein`
                : 'Puri train ko 360° ghumakar dekhein · Coach par click karke andar jayein'}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {/* 3 Clear View Modes */}
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-950 p-1 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setViewMode('station-walk')}
                className={`flex-1 sm:flex-none px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 transition-colors ${
                  viewMode === 'station-walk'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                <Footprints className="w-3.5 h-3.5" />
                <span>Station Walk</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = activeCoachCode === 'ENGINE' ? 'S1' : activeCoachCode;
                  onSelectCoach(target);
                  setViewMode('coach-walk');
                }}
                className={`flex-1 sm:flex-none px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 transition-colors ${
                  viewMode === 'coach-walk'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                <DoorOpen className="w-3.5 h-3.5" />
                <span>Coach Andar</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('train-orbit')}
                className={`flex-1 sm:flex-none px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 transition-colors ${
                  viewMode === 'train-orbit'
                    ? 'bg-slate-900 dark:bg-slate-700 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                <Train className="w-3.5 h-3.5" />
                <span>Puri Train</span>
              </button>
            </div>

            {/* Search "Apna naam chunein – apni seat par jayein" */}
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={studentQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setStudentQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Mera banda kaha hai? Naam likhein..."
                className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-8 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {studentQuery && (
                <button
                  type="button"
                  onClick={() => setStudentQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {searchOpen && (
                <div className="absolute right-0 left-0 top-full mt-1.5 z-40 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  <div className="px-3 py-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-50 dark:bg-slate-950">
                    <span>Booked Students ({allTrainPassengers.length})</span>
                    <button type="button" onClick={() => setSearchOpen(false)} className="text-slate-500">
                      Close
                    </button>
                  </div>
                  {filteredFinderPassengers.length === 0 ? (
                    <div className="p-3 text-xs text-slate-500 text-center">No matching student ticket found.</div>
                  ) : (
                    filteredFinderPassengers.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectStudentFromFinder(p)}
                        className="w-full px-3 py-2.5 text-left hover:bg-blue-50 dark:hover:bg-blue-950/50 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {p.student_name || p.passenger_name}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {p.class_name || 'Student'} · {p.district_name || p.pnr}
                          </div>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded-lg bg-emerald-600 text-white font-mono text-[11px] font-bold">
                          {p.coachCode} · #{p.seat_number || 'WL'}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Full Train Coach Strip (Engine -> SLR1 -> GS -> H1 -> A1..B6 -> PC -> S1..S8 -> SLR2) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {slots.map((s) => {
            const isActive = s.code === (viewMode === 'station-walk' ? nearbyCoachCode : activeCoachCode);
            const count = s.passengers.length;
            const hasBooked = count > 0;
            return (
              <button
                key={s.code}
                type="button"
                onClick={() => {
                  onSelectCoach(s.code);
                  if (s.cls === 'LOCO' && viewMode === 'coach-walk') {
                    setViewMode('station-walk');
                  }
                }}
                className={`shrink-0 h-8 px-2.5 rounded-full text-[11px] font-bold transition-all inline-flex items-center gap-1 border ${
                  s.cls === 'LOCO'
                    ? isActive
                      ? 'bg-red-600 text-white border-red-700 ring-2 ring-red-400'
                      : 'bg-red-600 text-white border-red-700'
                    : s.cls === 'PC'
                    ? isActive
                      ? 'bg-orange-600 text-white border-orange-700 ring-2 ring-slate-900 dark:ring-white'
                      : 'bg-orange-500 text-white border-orange-600'
                    : hasBooked
                    ? isActive
                      ? `${CLASS_LIVERY[s.cls].pill} border-transparent ring-2 ring-slate-900 dark:ring-white shadow-sm`
                      : `${CLASS_LIVERY[s.cls].pill} border-transparent opacity-90 hover:opacity-100`
                    : isActive
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white border-slate-900 dark:border-white ring-1 ring-slate-900 dark:ring-white'
                    : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                <span>{s.cls === 'LOCO' ? '🚂' : s.label}</span>
                {hasBooked && (
                  <span className="text-[10px] font-mono bg-black/25 px-1 rounded-full leading-tight">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3D Interactive WebGL Viewport (Zero backdrop-filter over WebGL!) */}
      <div className="relative w-full h-[430px] sm:h-[510px] lg:h-[550px] bg-slate-900 select-none overflow-hidden">
        {/* Isolated Empty WebGL Mount Div */}
        <div ref={mountRef} className="w-full h-full touch-none" />

        {/* Top-Left Spec Badge */}
        <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-col gap-1.5 max-w-[230px]">
          <div className="rounded-2xl bg-slate-900/90 text-white px-3.5 py-2.5 shadow-lg border border-white/10">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-extrabold tracking-tight">
                {viewMode === 'station-walk' ? nearbySlot?.label || 'S1' : activeSlot?.label || 'S1'}
              </span>
              <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/15 text-amber-200">
                {viewMode === 'station-walk'
                  ? 'Platform 1'
                  : viewMode === 'coach-walk'
                  ? 'Inside Coach'
                  : '3D Orbit'}
              </span>
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              {(viewMode === 'station-walk' ? nearbySlot : activeSlot)
                ? CLASS_LIVERY[(viewMode === 'station-walk' ? nearbySlot : activeSlot)!.cls].name
                : 'Sleeper'}{' '}
              ·{' '}
              <strong className="text-white">
                {(viewMode === 'station-walk' ? nearbySlot : activeSlot)?.passengers.length || 0} students
              </strong>
            </div>
          </div>

          {hoveredInfo && (
            <div className="rounded-xl bg-slate-950/90 text-amber-200 px-3 py-1.5 text-[11px] font-semibold shadow-md border border-white/10 truncate">
              {hoveredInfo}
            </div>
          )}
        </div>

        {/* Top-Right Selected Student Tag / Camera POV Toggle */}
        <div className="absolute top-3 right-3 z-10 flex flex-col items-end gap-1.5">
          {isWalking && (
            <button
              type="button"
              onClick={() => setCameraPov((p) => (p === 'third-person' ? 'first-person' : 'third-person'))}
              className="rounded-xl bg-slate-900/90 hover:bg-slate-800 text-white px-3 py-1.5 text-[11px] font-bold border border-white/15 shadow-lg inline-flex items-center gap-1.5"
            >
              <Eye className="w-3.5 h-3.5 text-sky-400" />
              <span>{cameraPov === 'third-person' ? '3rd Person (Admi)' : '1st Person (Aankh)'}</span>
            </button>
          )}

          {selectedPassengerObj && viewMode === 'coach-walk' && selectedPassengerObj.coachCode === activeCoachCode && (
            <div className="rounded-2xl bg-emerald-700/95 text-white px-3 py-2 shadow-lg border border-emerald-400/40 flex items-center gap-2 max-w-[230px]">
              <UserCheck className="w-4 h-4 shrink-0 text-emerald-200" />
              <div className="min-w-0">
                <div className="text-[11px] font-extrabold truncate">
                  {selectedPassengerObj.student_name || selectedPassengerObj.passenger_name}
                </div>
                <div className="text-[10px] text-emerald-100 font-mono">
                  {selectedPassengerObj.coachCode} · Seat #{selectedPassengerObj.seat_number || 'WL'} (
                  {selectedPassengerObj.berth_type || 'Berth'})
                </div>
              </div>
            </div>
          )}
        </div>

        {/* === MOBILE GAME VIRTUAL JOYSTICK (Bottom-Left, only in Walk Modes) === */}
        {isWalking && !controlsCollapsed && (
          <div className="absolute bottom-3 left-3 z-20 flex flex-col items-center gap-1">
            <div
              ref={joystickBaseRef}
              onPointerDown={handleJoyDown}
              onPointerMove={handleJoyMove}
              onPointerUp={handleJoyUp}
              onPointerCancel={handleJoyUp}
              className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-slate-950/75 border-2 border-white/25 touch-none flex items-center justify-center shadow-2xl"
            >
              {/* Directional arrow hints */}
              <ArrowUp className="w-3.5 h-3.5 text-white/40 absolute top-2" />
              <ArrowDown className="w-3.5 h-3.5 text-white/40 absolute bottom-2" />
              <ArrowLeft className="w-3.5 h-3.5 text-white/40 absolute left-2" />
              <ArrowRight className="w-3.5 h-3.5 text-white/40 absolute right-2" />

              {/* Thumb Stick Knob */}
              <div
                style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
                className="w-12 h-12 rounded-full bg-blue-600 border-2 border-white shadow-lg flex items-center justify-center text-white pointer-events-none"
              >
                <Footprints className="w-5 h-5" />
              </div>
            </div>
            <span className="text-[10px] font-bold text-white bg-slate-950/80 px-2 py-0.5 rounded-full border border-white/15">
              Chalne ke liye (Move)
            </span>
          </div>
        )}

        {/* === MOBILE CAMERA LOOK PAD (Upar / Niche / Left / Right — Bottom-Right in Walk Modes) === */}
        {isWalking && !controlsCollapsed && (
          <div className="absolute bottom-3 right-3 z-20 flex flex-col items-center gap-1">
            <div className="grid grid-cols-3 gap-1 bg-slate-950/75 p-1.5 rounded-2xl border border-white/20 shadow-2xl">
              <div />
              <button
                type="button"
                aria-label="Look Up"
                onPointerDown={() => startLookHold(0, 1.55)}
                onPointerUp={stopLookHold}
                onPointerLeave={stopLookHold}
                onPointerCancel={stopLookHold}
                className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-blue-600 active:bg-blue-500 text-white flex items-center justify-center touch-none"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
              <div />

              <button
                type="button"
                aria-label="Look Left"
                onPointerDown={() => startLookHold(1.85, 0)}
                onPointerUp={stopLookHold}
                onPointerLeave={stopLookHold}
                onPointerCancel={stopLookHold}
                className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-blue-600 active:bg-blue-500 text-white flex items-center justify-center touch-none"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Center View"
                onClick={() => {
                  playerRef.current.targetPitch = 0;
                  engineRef.current?.wakeLoop();
                }}
                className="w-9 h-9 rounded-xl bg-slate-700 hover:bg-slate-600 text-amber-300 flex items-center justify-center"
                title="Seedha Dekho"
              >
                <Compass className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Look Right"
                onPointerDown={() => startLookHold(-1.85, 0)}
                onPointerUp={stopLookHold}
                onPointerLeave={stopLookHold}
                onPointerCancel={stopLookHold}
                className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-blue-600 active:bg-blue-500 text-white flex items-center justify-center touch-none"
              >
                <ArrowRight className="w-4 h-4" />
              </button>

              <div />
              <button
                type="button"
                aria-label="Look Down"
                onPointerDown={() => startLookHold(0, -1.55)}
                onPointerUp={stopLookHold}
                onPointerLeave={stopLookHold}
                onPointerCancel={stopLookHold}
                className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-blue-600 active:bg-blue-500 text-white flex items-center justify-center touch-none"
              >
                <ArrowDown className="w-4 h-4" />
              </button>
              <div />
            </div>
            <span className="text-[10px] font-bold text-white bg-slate-950/80 px-2 py-0.5 rounded-full border border-white/15">
              Upar / Niche / Side
            </span>
          </div>
        )}

        {/* === CENTER BOTTOM ACTION DOCK (Entry / Exit / Collapse Controls) === */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={() => setControlsCollapsed((c) => !c)}
            className="px-2.5 py-0.5 rounded-full bg-slate-950/85 text-slate-200 text-[10px] font-semibold border border-white/15"
          >
            {controlsCollapsed ? '▴ Controls Dikhao' : '▾ Hide HUD'}
          </button>

          {!controlsCollapsed && (
            <div className="flex items-center gap-2 rounded-2xl bg-slate-950/90 border border-white/15 px-2.5 py-1.5 shadow-2xl">
              {viewMode === 'station-walk' && nearbySlot && nearbySlot.cls !== 'LOCO' && (
                <button
                  type="button"
                  onClick={() => enterCoachNow(nearbySlot.code)}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-1.5 text-xs font-extrabold shadow-md active:scale-[0.97]"
                >
                  <DoorOpen className="w-4 h-4" />
                  <span>{nearbySlot.label} me Entry</span>
                </button>
              )}

              {viewMode === 'coach-walk' && (
                <>
                  <button
                    type="button"
                    onClick={() => setViewMode('station-walk')}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 px-3 py-1.5 text-xs font-extrabold shadow-md active:scale-[0.97]"
                  >
                    <LogOut className="w-3.5 h-3.5 rotate-180" />
                    <span>Station Par Utro</span>
                  </button>
                  {selectedPassengerObj?.seat_number && selectedPassengerObj.coachCode === activeCoachCode && (
                    <button
                      type="button"
                      onClick={() => placeExplorerInCoach(selectedPassengerObj.seat_number)}
                      className="min-h-[38px] inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 text-xs font-bold"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>#{selectedPassengerObj.seat_number}</span>
                    </button>
                  )}
                </>
              )}

              {viewMode === 'train-orbit' && activeSlot && activeSlot.cls !== 'LOCO' && (
                <button
                  type="button"
                  onClick={() => enterCoachNow(activeSlot.code)}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white px-4 py-1.5 text-xs font-extrabold shadow-md"
                >
                  <DoorOpen className="w-4 h-4" />
                  <span>{activeSlot.label} me Entry</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Legend Bar */}
      <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-red-600" /> Engine (WAP-7)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-700" /> First AC (1A)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-purple-600" /> AC 2 Tier (2A)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-sky-600" /> AC 3 Tier (3A)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-600" /> Sleeper (SL)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-orange-500" /> Bhari Seat (Student)
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Aapki / Selected Seat
        </span>
      </div>
    </div>
  );
};
