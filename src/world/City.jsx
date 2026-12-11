import { sailboatGeo, motorboatGeo } from './landmarks/flamengoMeshes.js'
import { propMaterial } from './propParts.js'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { game } from '../game.js'
import { SUN_DIR, SUN_COLOR, NIGHT } from './env.js'
import { addSolid, addHall, resetSolids, groundAt, solidTopAt } from './collide.js'
import { makeInstanced } from './instancing.js'
import { planCity, planDetails, BUILD_HALF, districtAt, blockSites } from './buildings.js'
import { buildingMeshes, updateBuildingDetail } from './buildingMeshes.js'
import { quayMeshes } from './quayMeshes.js'
import { WEAR_GLSL, wearTexture } from './weathering.js'
import { planStreetProps } from './streetProps.js'
import StreetProps, { StreamedProps } from './StreetProps.jsx'
import ParkedBikes from './ParkedBikes.jsx'
import { planPotholes } from './potholes.js'
import { setPotholes } from './potholeWorld.js'
import { potholeMesh } from './potholeMeshes.js'
import { planLightPools, lightPoolMesh } from './lightPools.js'
import { planStreets, CELL } from './streets.js'
import { planCoast, onSeafront } from './coast.js'
import { planSpots } from '../delivery/spots.js'
import { setDeliveryWorld } from '../delivery/deliveryWorld.js'
import { setInteriorRooms } from '../interiors/interiorsWorld.js'
import { buildTrafficNet } from '../traffic/trafficNet.js'
import { Traffic } from '../traffic/traffic.js'
import { setTraffic } from '../traffic/trafficWorld.js'
import { buildFavelaWorld, favelaWorld } from './favelas/favelaWorld.js'
import { landmarks, summitTrees, nearLandmark } from './landmarks/landmarks.js'
import { fort } from './landmarks/fort.js'
import { port } from './landmarks/port.js'
import { historic } from './landmarks/historic.js'
import { colombo } from './landmarks/colombo.js'
import { gabinete } from './landmarks/gabinete.js'
import { lapa } from './landmarks/lapa.js'
import { cinelandia } from './landmarks/cinelandia.js'
import { flamengo } from './landmarks/flamengo.js'
import { santaTeresa } from './landmarks/santaTeresa.js'
import { airport } from './landmarks/airport.js'
import Landmarks from './landmarks/Landmarks.jsx'
import { favelaMeshes } from './favelas/favelaMeshes.js'
import { favelaBaySeed } from './favelas/favelaDetail.js'
import { favelaCloseMeshes } from './favelas/favelaDetailMeshes.js'
import { favelaLifeMeshes, favelaStreamed } from './favelas/favelaLifeMeshes.js'
import { coastMeshes, coastStreamed } from './coastMeshes.js'
import { planParks } from './parks.js'
import { parkMeshes } from './parkMeshes.js'
import { planJardim } from './jardim.js'
import { fringeTrees } from './cityEdge.js'
import { jardimMeshes } from './jardimMeshes.js'
import TreeField from './trees/TreeField.jsx'
import Clouds from './Clouds.jsx'
import People from '../people/People.jsx'
import { planStaticPeople, planTableware } from '../people/peoplePlan.js'
import { makePeopleWorld } from '../people/peopleWorld.js'
import { planSoundscape } from '../audio/soundscape.js'
import { ambience } from '../audio/ambience.js'
import { planInteriors } from '../interiors/interiorPlan.js'
import Interiors from '../interiors/Interiors.jsx'
import {
  heightAt, coastZ, lagoaShoreDist, fbm, mulberry32, FAVELAS,
  CITY, cityCols, cityTop, cityFoot, cityPlaza, JOCKEY, LAGOA,
  landmarkGround, fortDist, landmarkSite,
} from './terrain.js'

const rand = mulberry32(42)
const pick = (arr) => arr[Math.floor(rand() * arr.length)]
// unit box with its base at y=0
const boxGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
const flatMat = () => new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 })

// How far favela houses are sunk into the hillside, so the downhill wall still
// reaches the ground on steep slopes, and the steepest slope they are built on.
const FAVELA_SINK = 4
const FAVELA_MAX_SLOPE = 1.05

// Favela houses: each storey built when the money came, so the ground floor is
// painted and the ones above often still bare brick between grey concrete
// columns and beams, or rough render; framed windows with grilles, shutters or
// a curtain, now and then blue glass; streaks under the sills and damp at the
// foot. The front (local +z: the street, or downhill) has the door at street
// level, or a roller shutter (a shop, vHouse.x 1) or an open bar with its
// counter and shelves (2). Roofs are bare slabs or corrugated sheet (vHouse.y).
// aHouse.z is the integer bay seed for the houses with close-up geometry.
const FAVELA_BAY_GLSL = /* glsl */ `
  float favelaBayRoll(float seed, float bay, float storeyId, float axis) {
    float key = seed + bay * 17.0 + storeyId * 53.0 + axis * 31.0;
    return mod(key * (key + 61.0), 253.0) / 253.0;
  }
`
const FAVELA_FACADE = /* glsl */ `
        float winMask = 0.0;
        float winGlint = 0.0;
        vec3 winLight = vec3(0.0);
        float h = vBoxPos.y - ${FAVELA_SINK.toFixed(1)}; // houses are sunk into the slope
        float floorH = 3.0;
        float s7 = fract(vSeed * 7.0), s13 = fract(vSeed * 13.0), s31 = fract(vSeed * 31.0);
        if (abs(vBoxNormal.y) > 0.5) {
          vec2 edge = 0.5 * vBoxSize.xz - abs(vBoxPos.xz);
          float rim = 1.0 - smoothstep(0.3, 0.45, min(edge.x, edge.y));
          vec3 slab = vec3(0.60, 0.58, 0.55) * (0.88 + 0.24 * s13);
          // water stains and patches on the slab
          float stain = towerHash(floor(vBoxPos.xz * 0.9) + vSeed * 9.0);
          slab *= 0.9 + 0.1 * stain;
          float ridge = vBoxPos.x * 2.6;
          float ridges = mix(0.86 + 0.14 * smoothstep(0.3, 0.5, abs(fract(ridge) - 0.5) * 2.0), 0.93, smoothstep(0.3, 0.8, fwidth(ridge)));
          vec3 sheet = mix(vec3(0.58, 0.60, 0.60), vec3(0.50, 0.33, 0.24), step(0.6, s31)) * ridges;
          // rust and moss creep across the sheets
          sheet *= 0.85 + 0.15 * towerHash(floor(vBoxPos.xz * vec2(0.6, 1.2)) + vSeed * 3.0);
          diffuseColor.rgb = vHouse.y > 0.5 ? sheet : mix(slab, diffuseColor.rgb * 0.9, rim);
        } else {
          bool xFace = abs(vBoxNormal.x) > 0.5;
          bool front = !xFace && vBoxNormal.z > 0.5;
          float along = xFace ? vBoxPos.z * sign(vBoxNormal.x) * -1.0 : vBoxPos.x * sign(vBoxNormal.z);
          float wallW = xFace ? vBoxSize.z : vBoxSize.x;
          float storey = floor(max(h, 0.0) / floorH);
          float floors = floor((vBoxSize.y - ${FAVELA_SINK.toFixed(1)}) / floorH + 0.01);
          float fy = h / floorH;
          float sy = fract(fy);

          // what each storey is finished in: 0 paint, 1 bare brick in a concrete frame, 2 grey render
          float fr = towerHash(vec2(storey, vSeed * 53.0));
          float finish = 0.0;
          // (most of a real hillside is bare brick and grey block; paint is the minority, and mostly at street level)
          if (storey > 0.5) finish = fr < 0.52 ? 1.0 : (fr < 0.72 ? 2.0 : 0.0);
          else if (s7 < 0.24) finish = 1.0; // never painted at all
          else if (s7 < 0.36) finish = 2.0; // rendered, never painted
          vec3 wall = diffuseColor.rgb;
          if (finish > 1.5) wall = vec3(0.60, 0.58, 0.54) * (0.92 + 0.12 * fr);
          bool greyBlock = vHouse.z > 0.0 && finish > 1.5 && s31 < 0.52;
          if ((finish > 0.5 && finish < 1.5) || greyBlock) {
            // Ceramic or grey concrete blocks in staggered courses.
            vec2 bp = vec2(along / (greyBlock ? 0.43 : 0.39), h / 0.2);
            bp.x += 0.5 * mod(floor(bp.y), 2.0);
            vec2 bf = fract(bp), bw = fwidth(bp);
            float bx = smoothstep(0.03, 0.03 + bw.x * 1.5, bf.x) * smoothstep(0.03, 0.03 + bw.x * 1.5, 1.0 - bf.x);
            float by = smoothstep(0.06, 0.06 + bw.y * 1.5, bf.y) * smoothstep(0.06, 0.06 + bw.y * 1.5, 1.0 - bf.y);
            float far = smoothstep(0.2, 0.6, max(bw.x, bw.y));
            vec3 block = greyBlock ? vec3(0.48, 0.47, 0.44) : vec3(0.66, 0.36, 0.22);
            vec3 mortar = greyBlock ? vec3(0.37, 0.36, 0.34) : vec3(0.62, 0.57, 0.50);
            vec3 brick = block * (0.82 + 0.3 * towerHash(floor(bp) + vSeed * 17.0));
            wall = mix(mix(mortar, brick, bx * by), greyBlock ? mix(mortar, block, 0.82) : vec3(0.62, 0.38, 0.26), far);
            // the reinforced-concrete frame the bricks fill: corner columns, a beam under each slab
            float colW = 0.24;
            float col = step(wallW * 0.5 - colW, abs(along)) + (wallW > 6.0 ? step(abs(along), colW * 0.5) : 0.0);
            float beam = step(0.88, sy);
            wall = mix(wall, vec3(0.62, 0.60, 0.56) * (0.9 + 0.1 * fr), clamp(col + beam, 0.0, 1.0));
          }
          // concrete slab edge between storeys
          float fwy = fwidth(fy);
          float slabEdge = (1.0 - smoothstep(0.08, 0.08 + fwy, sy)) * step(0.5, storey) * (1.0 - smoothstep(0.25, 0.6, fwy));
          wall = mix(wall, vec3(0.66, 0.64, 0.60), slabEdge * 0.8);
          // rain streaks down from the top, dirt splashed up the bottom metre
          float streak = towerHash(vec2(floor(along * 2.5), vSeed * 41.0));
          wall *= 1.0 - 0.13 * streak * smoothstep(0.4, 1.0, streak) * (0.4 + 0.6 * smoothstep(0.0, floors * floorH, h));
          // pichação: a tag scrawled along the ground floor, not on every house
          float tu = along - (s31 - 0.5) * max(wallW - 2.2, 0.0) + 0.9;
          float tv = h - 1.3 - s7 * 0.35;
          float tyy = 0.15 * sin(tu * 22.0 + s13 * 40.0) * (0.7 + 0.3 * sin(tu * 3.7 + s7 * 9.0)) + 0.04 * sin(tu * 2.3 + s31 * 9.0);
          float tagW = fwidth(tv);
          float tagNear = 1.0 - smoothstep(0.02, 0.05, tagW);
          float tag = (1.0 - smoothstep(0.028, 0.028 + tagW * 1.5, abs(tv - tyy))) * step(0.0, tu) * step(tu, 1.8) * step(abs(tv), 0.35) * tagNear;
          vec3 tagC = s13 < 0.6 ? vec3(0.06, 0.06, 0.07) : (s13 < 0.8 ? vec3(0.12, 0.2, 0.55) : vec3(0.55, 0.1, 0.12));
          wall = mix(wall, tagC, tag * step(towerHash(vec2(vSeed * 3.0, xFace ? 1.0 : 2.0)), 0.3) * step(storey, 0.5) * 0.85);
          // ---- age (weathering.js): every house worn, some very ----
          float wear = 0.5 + 0.5 * fract(vSeed * 3.71);
          {
            vec2 wp = vec2(along + vSeed * 50.0 + (xFace ? 17.0 : 0.0), h);
            float wpx = max(fwidth(along), fwidth(h));
            float edge = wallW * 0.5 - abs(along);
            // metres under the slab above, or under a sill
            float below = min((1.0 - sy) * floorH, sy * floorH < 0.95 ? 0.95 - sy * floorH : 99.0);
            if (finish < 0.5) wall = wFade(wall, wear);
            // paint and render come away (painted storeys down to render then brick, rendered ones to brick),
            // worst at the corners and low down: crumbling
            if ((finish < 0.5 || finish > 1.5) && wpx < 0.12) {
              float peel = wPeel(wp, wear * (finish > 1.5 ? 0.8 : 1.0), edge, h, vSeed * 13.0) * (1.0 - smoothstep(0.05, 0.12, wpx));
              if (finish > 1.5) peel = min(2.0, peel * 2.0);
              wall = wUnder(wall, peel, wp, wpx, vSeed * 5.0);
            } else if (finish > 0.5 && finish < 1.5) {
              // bare brick: chipped, the odd block broken out to the dark behind
              float chip = step(0.93 - wear * 0.04, towerHash(floor(vec2(along / 0.39, h / 0.2)) + vSeed * 7.0)) * (1.0 - smoothstep(0.03, 0.08, wpx));
              wall = mix(wall, vec3(0.2, 0.15, 0.12), chip * 0.8);
            }
            wall *= 1.0 - 0.7 * wCrack(wp, wear, wpx, vSeed * 3.0);
            wall = wGrime(wall, wp, below, h, wear, wpx, vSeed * 7.0);
            // pichação lettering along some ground floors
            float tagRow = wTags(vec2(along + wallW * 0.5 - 0.3, h - 1.0 - 0.4 * s31), 0.5, wpx, floor(vSeed * 89.0));
            wall = mix(wall, tagC, tagRow * step(towerHash(vec2(vSeed * 5.0, xFace ? 3.0 : 4.0)), 0.35) * step(storey, 0.5) * 0.9);
          }
          if (h < 0.0) wall = vec3(0.42, 0.36, 0.32);
          wall *= mix(0.74, 1.0, smoothstep(0.0, 1.6, h));

          // windows, one per bay where there is one
          float bays = max(1.0, floor(wallW / 2.6));
          vec2 cell = vec2((along / wallW + 0.5) * bays, fy);
          vec2 id = floor(cell);
          vec2 f = cell - id;
          vec2 fw = fwidth(cell);
          float distFade = smoothstep(0.3, 0.8, max(fw.x, fw.y));
          float bayW = wallW / bays;
          // in metres within the bay
          float bx = (f.x - 0.5) * bayW, by = f.y * floorH;
          bool detailedFace = vHouse.z > 0.0;
          float hasRoll = detailedFace ? favelaBayRoll(vHouse.z, id.x, id.y, xFace ? 1.0 : 0.0) :
            towerHash(id + vSeed * 71.0 + (xFace ? 3.0 : 0.0));
          float has = step(hasRoll, front ? 0.8 : 0.62) * step(0.0, h) * step(id.y, floors - 1.0);
          float doorBay = detailedFace ? mod(vHouse.z, bays) : floor(s13 * bays);
          float paintedDetail = detailedFace ? smoothstep(104.0, 116.0, length(cameraPosition.xz - vHouseCenter)) : 1.0;
          bool street = front && storey < 0.5 && h >= 0.0;
          vec3 metal = s31 < 0.3 ? vec3(0.12, 0.13, 0.13) : (s31 < 0.55 ? vec3(0.85, 0.85, 0.82) : (s31 < 0.78 ? vec3(0.12, 0.32, 0.2) : vec3(0.36, 0.22, 0.14)));
          vec3 color = wall;

          if (street && vHouse.x > 0.5) {
            // the shop front, across the whole ground floor but the pillars at its ends
            float inFront = step(abs(along), wallW * 0.5 - 0.3) * step(by, 2.45);
            if (vHouse.x < 1.5) {
              // a roller shutter, ribbed, scuffed, tagged with pichação
              float rib = fract(by / 0.09);
              vec3 shutter = vec3(0.56, 0.58, 0.58) * (0.86 + 0.14 * smoothstep(0.2, 0.5, abs(rib - 0.5) * 2.0));
              shutter = mix(shutter, tagC, tag * 0.85);
              float tag2u = along + (s31 - 0.5) * 1.2 + 0.7, tag2v = by - 0.75;
              float tag2y = 0.12 * sin(tag2u * 17.0 + s7 * 30.0) * (0.6 + 0.4 * sin(tag2u * 5.1)) + 0.03 * sin(tag2u * 2.0);
              shutter = mix(shutter, vec3(0.6, 0.12, 0.1), (1.0 - smoothstep(0.03, 0.03 + tagW * 1.5, abs(tag2v - tag2y))) * step(0.0, tag2u) * step(tag2u, 1.4) * step(abs(tag2v), 0.3) * tagNear * step(0.4, s13));
              color = mix(color, shutter, inFront);
              color = mix(color, vec3(0.3, 0.3, 0.3), inFront * (1.0 - smoothstep(0.0, 0.12, abs(by - 2.4))));
            } else {
              // open: the dark room, a tiled counter, shelves of bottles behind, a light on
              vec3 room = vec3(0.10, 0.09, 0.08);
              float shelf = step(1.3, by) * step(by, 2.2) * step(0.5, fract(by / 0.3));
              vec3 bottles = mix(vec3(0.5, 0.25, 0.1), vec3(0.2, 0.45, 0.25), step(0.5, towerHash(floor(vec2(along * 6.0, by / 0.3)))));
              room = mix(room, bottles * 0.8, shelf * (1.0 - distFade));
              float counter = step(by, 1.05);
              vec3 tile = mix(vec3(0.85, 0.86, 0.84), vec3(0.2, 0.4, 0.7), step(0.5, s7)) * (0.9 + 0.1 * step(0.08, fract(along * 5.0)) * step(0.08, fract(by * 5.0)));
              room = mix(room, tile, counter);
              color = mix(color, room, inFront);
              winMask = inFront * (1.0 - counter) * 0.3;
              winGlint = inFront * (1.0 - counter) * step(1.2, by) * 0.04;
            }
          } else if (street && id.x == doorBay) {
            // the front door: a painted steel door, a step, a light over it
            float dx = abs(bx), inDoor = step(dx, 0.48) * step(by, 2.12);
            float panel = step(0.5, fract(by / 0.35)) * 0.08;
            vec3 door = metal * (0.9 + panel);
            float frame = inDoor * (1.0 - step(dx, 0.42) * step(by, 2.06));
            color = mix(color, door, inDoor);
            color = mix(color, vec3(0.5, 0.5, 0.48), frame);
            color = mix(color, vec3(0.55, 0.53, 0.5), step(dx, 0.7) * step(by, 0.12));
          } else if (has > 0.5) {
            // a window: its frame, a sill, then grille, shutters, curtain or blue glass
            float k = detailedFace ? favelaBayRoll(vHouse.z + 29.0, id.y, id.x, 2.0) : towerHash(id.yx + vSeed * 23.0);
            float ww = street ? 0.55 : 0.6, y0 = 1.05, y1 = 2.25;
            float inWin = step(abs(bx), ww) * step(y0, by) * step(by, y1);
            float frameW = 0.07;
            float glass = step(abs(bx), ww - frameW) * step(y0 + frameW, by) * step(by, y1 - frameW);
            float sill = step(abs(bx), ww + 0.1) * step(y0 - 0.1, by) * step(by, y0);
            vec3 pane = vec3(0.07, 0.08, 0.11);
            float isGlass = 1.0;
            float bars = 0.0;
            if (k < 0.32 || street) {
              // iron bars over the window
              float bar = step(0.78, fract(bx / 0.14 + 0.5)) + step(0.9, fract((by - y0) / 0.6));
              bars = clamp(bar, 0.0, 1.0) * (1.0 - distFade);
              pane = mix(pane, metal, bars * paintedDetail);
            } else if (k < 0.55) {
              // shutters closed, their slats
              pane = (s7 < 0.5 ? vec3(0.78, 0.76, 0.7) : metal * 1.4) * (0.85 + 0.15 * step(0.5, fract(by / 0.08)));
              isGlass = 0.0;
            } else if (k < 0.82) {
              // a curtain drawn half across
              vec3 curtain = towerHash(id + vSeed) < 0.5 ? vec3(0.75, 0.55, 0.45) : vec3(0.55, 0.62, 0.75);
              pane = mix(pane, curtain * 0.6, step(bx, (k - 0.55) * 3.0 - 0.4));
            } else {
              pane = vec3(0.2, 0.32, 0.38);
            }
            vec3 frameC = s13 < 0.5 ? vec3(0.82, 0.82, 0.8) : metal;
            color = mix(color, frameC, inWin * (1.0 - glass) * (1.0 - distFade));
            color = mix(color, vec3(0.7, 0.68, 0.64), sill * (1.0 - inWin) * (1.0 - distFade));
            float g = mix(glass, 0.18, distFade);
            color = mix(color, distFade > 0.99 ? vec3(0.07, 0.08, 0.11) : pane, g);
            // a dirty streak under the sill, rust bleeding from the bars
            color *= 1.0 - 0.12 * step(abs(bx), ww * 0.8) * step(by, y0 - 0.1) * step(y0 - 0.9, by) * (1.0 - distFade);
            float rustRun = step(0.5, bars + step(k, 0.32)) * (1.0 - smoothstep(0.0, 0.5 + 0.6 * wNoise(vec2(bx * 9.0, vSeed)), y0 - 0.1 - by)) * step(by, y0 - 0.1)
              * smoothstep(0.55, 0.85, wNoise(vec2(bx * 7.0 + vSeed * 3.0, 1.0))) * step(abs(bx), ww);
            color = mix(color, vec3(0.36, 0.17, 0.08), rustRun * wear * 0.6 * (1.0 - distFade));
            winMask = g * isGlass;
            // a few lights already on at dusk; at night, more than half
            winGlint = winMask * mix(step(0.92, towerHash(id.yx + vSeed * 19.0)), 0.08, distFade) * 0.6;
            float tone = towerHash(id + vSeed * 61.0);
            winLight = winMask * mix(step(0.42, towerHash(id + vSeed * 29.0 + 5.0)), 0.55, distFade)
              * mix(mix(vec3(1.0, 0.62, 0.3), vec3(0.88, 0.9, 1.0), step(0.7, tone)), vec3(0.35, 0.5, 1.0), step(0.93, tone))
              * (1.0 - bars * 0.85);
          }
          diffuseColor.rgb = color;
        }
`

// Shared plumbing for box facades drawn in the fragment shader. `facade` is
// GLSL that runs after the instance colour is read; it edits diffuseColor and
// sets winMask (glass, 0-1) and winGlint (glowing glass, 0-1). It can use
// vBoxPos (metres from the box's base centre), vBoxSize, vBoxNormal (object
// space) and vSeed (0-1, one value per building).
function facadeMat(key, facade, house = false) {
  const mat = flatMat()
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = { value: SUN_DIR }
    shader.uniforms.uSunColor = { value: SUN_COLOR }
    shader.uniforms.uNight = NIGHT
    shader.uniforms.uWearTex = { value: wearTexture() }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vBoxPos;
        varying vec3 vBoxSize;
        varying vec3 vBoxNormal;
        varying float vSeed;
        ${house ? 'attribute vec3 aHouse;\n        varying vec3 vHouse;\n        varying vec2 vHouseCenter;' : ''}`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        ${house ? 'vHouse = aHouse; vHouseCenter = instanceMatrix[3].xz;' : ''}
        vBoxSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vBoxPos = position * vBoxSize;
        vBoxNormal = normal;
        vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNight;
        varying vec3 vBoxPos;
        varying vec3 vBoxSize;
        varying vec3 vBoxNormal;
        varying float vSeed;
        ${house ? 'varying vec3 vHouse;\n        varying vec2 vHouseCenter;\n' + FAVELA_BAY_GLSL : ''}
        float towerHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        ${WEAR_GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + facade)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.5, winMask);`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        totalEmissiveRadiance += uSunColor * winGlint * 1.8 * (1.0 - uNight) + winLight * uNight * 1.4;`)
  }
  mat.customProgramCacheKey = () => key
  return mat
}

const FAVELA_COLORS = ['#b5532d', '#c9713f', '#d9894f', '#a8462a', '#e3a0a4', '#e8c547', '#3fa7a0', '#4a78c2', '#ece3d3', '#7fb069', '#d65f5f', '#c2b280']

// The first tower layout drew this many numbers from the shared `rand` stream.
// The buildings now use their own per-block streams (so editing the terrain
// can't reshuffle them); burning the old count keeps the scenery built later
// (umbrellas, palms, clouds, boats) exactly where it was.
const LEGACY_CITY_RAND_CALLS = 4465

// The city blocks, lined wall to wall with buildings (see buildings.js for the
// plan and buildingMeshes.js for how they are drawn). Also fills the city grid
// the ground shader reads, and registers every building as a solid. Returns
// the meshes and the sidewalk props (drawn near the rider by StreetProps.jsx).
function buildCity() {
  for (let i = 0; i < LEGACY_CITY_RAND_CALLS; i++) rand()
  const plan = planCity()
  for (const i of plan.plazas) cityPlaza[i] = CELL.square
  for (const i of plan.forecourts) cityPlaza[i] = CELL.forecourt
  for (const { i, top } of plan.blocks) {
    cityTop[i] = top
    cityFoot[i] = BUILD_HALF * 2
  }
  // the rider meets the ground floor, which is set back under the floors above on shopping streets
  for (const b of plan.buildings) addSolid(b.groundBox.x, b.groundBox.z, b.groundBox.sx, b.groundBox.sz, b.ry || 0, b.floorY + b.height, 'building')
  const details = planDetails(plan.buildings)
  for (const s of details.solids) addSolid(s.x, s.z, s.sx, s.sz, s.ry || 0, s.top, 'fence') // lobby fences and planters
  const streets = planStreets(cityTop, cityPlaza)
  // the seafront: its kerbs open where the streets reach it, so it needs them first
  const coast = planCoast(streets)
  // the favelas with streets (Vidigal, with Avenida Niemeyer, and Cantagalo): their roads, ground and houses; and the
  // roads round the city's edge, which the street signs at the junctions they leave from need to know of
  const favelas = buildFavelaWorld(cityTop, streets, { why: blockSites().why, buildings: plan.buildings }, () => game.onFoot)
  if (import.meta.env.DEV) window.__favelas = favelas
  // Santa Teresa's houses, garden walls, lamps and trees (landmarks/santaTeresa.js, planned with the favelas' world)
  const st = santaTeresa()
  if (st) for (const s of st.solids) addSolid(s.x, s.z, s.sx, s.sz, s.ry, s.top, s.kind === 'wall' ? 'building' : s.kind === 'tree' ? 'tree' : 'prop')
  const props = planStreetProps(plan, details, streets, favelas.edgeArms)
  for (const s of props.solids) addSolid(s.x, s.z, s.sx, s.sz, s.ry, s.top, 'prop') // kiosks, parked bikes and cars, crates, street trees and lights
  for (const s of coast.solids) addSolid(s.x, s.z, s.sx, s.sz, s.ry, s.top, 'prop') // its signal posts too
  // the landmarks you can go up: the stations' floors and walls, the terraces, their railings (landmarks/)
  for (const r of landmarks().rides) for (const s of r.solids) addSolid(s.x, s.z, s.sx, s.sz, s.ry, s.top, s.kind === 'wall' ? 'building' : 'prop')
  // and Forte de Copacabana (landmarks/fort.js)
  for (const s of fort().solids) addSolid(s.x, s.z, s.sx, s.sz, s.ry, s.top, s.kind === 'wall' ? 'building' : s.kind === 'tree' ? 'tree' : 'prop')
  // the halls you walk into: their walls, steps and furniture as solids, their floors and ceilings as halls
  for (const h of [colombo(), gabinete()]) addHall(h.hall)
  for (const s of [...port().solids, ...historic().solids, ...colombo().solids, ...gabinete().solids, ...lapa().solids, ...cinelandia().solids, ...flamengo().solids, ...airport().solids]) addSolid(s.x, s.z, s.sx, s.sz, s.ry, s.top, s.kind === 'wall' ? 'building' : s.kind === 'tree' ? 'tree' : s.kind === 'bridge' ? 'bridge' : 'prop', s)
  // the shops you can walk into (interiors/): their pickups are collected at the counter
  const interiors = planInteriors(details.storefronts, plan.buildings, (x, z) => groundAt(x, z))
  if (import.meta.env.DEV) console.info(`Interiors: ${interiors.length} shops to walk into`)
  const spots = planSpots({ details, streets, districtAt, solids: [...props.solids, ...coast.solids], interiors })
  spots.dropoffs.push(...favelas.spots) // house doors up Vidigal's and Cantagalo's streets
  setDeliveryWorld({ ...spots, streets })
  setInteriorRooms(interiors)
  // potholes in the lanes and up the favelas: on the ground the rider rides on, tilted with it
  const potholes = planPotholes(streets, favelas.plan.roads, (x, z) => onSeafront(x, z, 6))
  const gn = { nx: 0, ny: 1, nz: 0 }
  for (const p of potholes) {
    p.y = groundAt(p.x, p.z, gn)
    p.nx = gn.nx; p.ny = gn.ny; p.nz = gn.nz
  }
  setPotholes(potholes)
  if (import.meta.env.DEV) console.info(`Potholes: ${potholes.length}`)
  if (import.meta.env.DEV) console.info(`Delivery spots: ${spots.pickups.length} pickups, ${spots.dropoffs.length} drop-offs`)
  // the moving traffic, on the same streets and the avenue, stopping at the same lights
  const traffic = new Traffic(buildTrafficNet(streets, coast), { seed: 11, ground: (x, z) => groundAt(x, z) })
  setTraffic(traffic)
  if (import.meta.env.DEV) window.__traffic = traffic
  // the avenue's traffic lights stream and run with the streets'
  for (const k of ['lightPoles', 'arms', 'heads', 'signs']) if (props[k]) props[k].push(...coast.signals[k], ...flamengo().signals[k]) // and the Aterro's crossings'
  return { meshes: [...buildingMeshes(plan, details), ...quayMeshes(), ...coastMeshes(coast), ...favelaMeshes(favelas), potholeMesh(potholes)], props, beach: coastStreamed(coast), coast, favelas, interiors }
}

// Every tree, as data for TreeField (trees/: drawn by level of detail round
// the rider): the lagoon's park, the squares (parks.js, which also places
// their benches, lamps and fountains), the seafront's palms and median, and
// the street trees (streetProps.js).
const LAGOON_TREES = ['amendoeira', 'sibipiruna', 'sibipiruna', 'flamboyant', 'ipe']
function buildTrees(coast, props) {
  const tr = mulberry32(77)
  const trees = []
  // lagoon: jittered grid over its bounding box, kept where it falls in the tree band
  const STEP = 10
  const reach = LAGOA.rMax + 60
  for (let z = LAGOA.z - reach; z < LAGOA.z + reach; z += STEP) {
    for (let x = LAGOA.x - reach; x < LAGOA.x + reach; x += STEP) {
      const px = x + (tr() - 0.5) * STEP, pz = z + (tr() - 0.5) * STEP
      const d = lagoaShoreDist(px, pz)
      if (d < 15 || d > 25 || tr() < 0.3 || heightAt(px, pz) > 4) continue
      const h = heightAt(px, pz)
      trees.push({ x: px, y: h, z: pz, ry: tr() * 6.28, s: 0.85 + tr() * 0.35, species: LAGOON_TREES[Math.floor(tr() * LAGOON_TREES.length)] })
      addSolid(px, pz, 0.6, 0.6, 0, h + 3, 'tree')
    }
  }
  const squares = []
  for (let i = 0; i < cityPlaza.length; i++) if (cityPlaza[i] === CELL.square) squares.push(i)
  const parks = planParks(squares)
  for (const s of parks.solids) addSolid(s.x, s.z, s.sx, s.sz, s.ry, s.top, 'tree')
  // the botanical garden: its trees, the imperial palms and the rest (jardim.js)
  const jardim = planJardim()
  for (const s of jardim.solids) addSolid(s.x, s.z, s.sx, s.sz, s.ry, s.top, s.kind)
  // the belt of trees at the foot of the hills round the city (cityEdge.js), clear of the houses there
  const fg = favelaWorld().ground
  const clear = (x, z) => fg.clearance(x, z) < 3 || nearLandmark(x, z) || fortDist(x, z) < 8 || landmarkSite(x, z, 10) || [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]].some(([dx, dz]) => solidTopAt(x + dx, z + dz) > groundAt(x + dx, z + dz) + 0.3)
  const fringe = fringeTrees(clear)
  for (const t of fringe) addSolid(t.x, t.z, 0.6, 0.6, 0, t.y + 3, 'tree')
  // and a few on Sugarloaf's summit
  const summit = summitTrees()
  for (const t of summit) addSolid(t.x, t.z, 0.6, 0.6, 0, t.y + 3, 'tree')
  fringe.push(...summit)
  // the fort's palms (their solids come with the fort's)
  fringe.push(...fort().palms, ...port().palms, ...historic().palms, ...lapa().trees, ...cinelandia().trees, ...flamengo().trees, ...(santaTeresa()?.trees || []))
  trees.push(...parks.trees, ...jardim.trees, ...fringe, ...coast.props.trees, ...(props.trees || []))
  return { meshes: [...parkMeshes(parks), ...jardimMeshes(jardim)], trees, parkLamps: parks.lamps, parks, jardim }
}

// The scattered favela layout this replaced drew this many numbers from the
// shared `rand` stream. Burning the same amount keeps everything built after
// the favelas (umbrellas, palms, clouds, boats) exactly where it was.
const LEGACY_FAVELA_RAND_CALLS = 58764

function buildFavelas(favelas) {
  for (let i = 0; i < LEGACY_FAVELA_RAND_CALLS; i++) rand()
  const houses = []
  const tanks = []
  // Houses sit on a jittered grid a little tighter than a house is wide, so
  // they touch and overlap wall to wall, and each one is turned to face
  // downhill so rows follow the contours like terraces. Each favela draws
  // from its own stream; the ones with streets are planned in favelaHouses.js.
  const STEP = 6.6
  for (const [k, f] of FAVELAS.entries()) {
    if (f.streets) continue
    const fr = mulberry32(101 + k * 7919)
    for (let gz = -f.r; gz <= f.r; gz += STEP) {
      for (let gx = -f.r; gx <= f.r; gx += STEP) {
        const x = f.x + gx + (fr() - 0.5) * STEP * 0.5
        const z = f.z + gz + (fr() - 0.5) * STEP * 0.5
        // ragged outline instead of a clean circle, plus the odd gap for alleys
        const edge = Math.hypot(x - f.x, z - f.z) / f.r + fbm(x * 0.012, z * 0.012, 2) * 0.22
        if (edge > 0.93 || fr() < 0.06) continue
        const h = heightAt(x, z)
        if (h < f.hMin || h > f.hMax) continue
        if (landmarkGround(x, z)) continue // the landmarks' grounds (Praia Vermelha, Cosme Velho, the summit)
        const e = 4
        const sx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e)
        const sz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e)
        const slope = Math.hypot(sx, sz)
        if (slope > FAVELA_MAX_SLOPE) continue // bare rock stays bare
        const w = 5 + fr() * 3.5
        const d = w * (0.75 + fr() * 0.4)
        const floors = Math.min(4, 1 + Math.floor(fr() * fr() * 4.5))
        const height = floors * 3 + 0.6
        // local +z points downhill; on flat ground fall back to the street grid
        const ry = (slope > 0.06 ? Math.atan2(-sx, -sz) : Math.round(fr() * 4) * (Math.PI / 2)) + (fr() - 0.5) * 0.3
        const c = () => FAVELA_COLORS[Math.floor(fr() * FAVELA_COLORS.length)]
        houses.push({ x, y: h - FAVELA_SINK, z, ry, sx: w, sy: height + FAVELA_SINK, sz: d, c: c() })
        addSolid(x, z, w, d, ry, h + height, 'house')
        // "puxadinho": a smaller room added on the roof later, in its own colour.
        // Like the houses it is sunk (into the house below) so the shader's
        // storey maths is the same for both.
        let tx = x, tz = z, ty = h + height
        if (fr() < 0.4) {
          const aw = w * (0.5 + fr() * 0.3), ad = d * (0.5 + fr() * 0.3)
          const ox = (fr() - 0.5) * (w - aw), oz = (fr() - 0.5) * (d - ad)
          tx = x + Math.cos(ry) * ox + Math.sin(ry) * oz
          tz = z - Math.sin(ry) * ox + Math.cos(ry) * oz
          houses.push({ x: tx, y: ty - FAVELA_SINK, z: tz, ry, sx: aw, sy: 3.6 + FAVELA_SINK, sz: ad, c: c() })
          addSolid(tx, tz, aw, ad, ry, ty + 3.6, 'house')
          ty += 3.6
        }
        if (fr() < 0.35) tanks.push({ x: tx + (fr() - 0.5), y: ty, z: tz + (fr() - 0.5), sx: 1.1, sy: 1.3, sz: 1.1, c: '#2f6fd0' })
      }
    }
  }
  // Vidigal's and Cantagalo's, along their streets
  const own = favelas.houses
  houses.push(...own.houses)
  tanks.push(...own.tanks)
  for (const s of own.solids) addSolid(s.x, s.z, s.sx, s.sz, s.ry, s.top, 'house')
  const walls = favelas.guardWalls
  for (const w of walls) addSolid(w.x, w.z, w.sx, w.sz, w.ry, w.y + w.sy, 'wall')
  // the street life: poles, parked bikes, bar tables, trees in the gaps (favelaLife.js)
  for (const s of favelas.life.solids) addSolid(s.x, s.z, s.sx, s.sz, s.ry, s.top, 'prop')
  for (const w of favelas.detail.walls) addSolid(w.x, w.z, w.sx, w.sz, w.ry, w.top, 'wall', { bottom: w.bottom })
  for (const { balconies } of favelas.detail.homes) for (const b of balconies) {
    addSolid(b.x, b.z, b.sx, b.sz, b.ry, b.y + b.sy / 2, 'prop', { bottom: b.y - b.sy / 2 })
  }
  const tankGeo = new THREE.CylinderGeometry(1, 1, 1, 6).translate(0, 0.5, 0)
  // which front each house has (favelaLife.js marks the shops and bars) and whether its roof is corrugated sheet
  const sheetOf = (it) => (Math.sin(it.x * 12.9898 + it.z * 78.233) * 43758.5453 % 1 + 1) % 1 > 0.62 ? 1 : 0
  const detailed = new Set(own.homes.map((home) => home.box))
  const houseAttr = { aHouse: [3, (it) => [it.front || 0, it.sheet ?? sheetOf(it), detailed.has(it) ? favelaBaySeed(it) : 0]] }
  const close = favelaCloseMeshes(favelas.detail, own.tanks)
  const meshes = [
    makeInstanced(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), facadeMat('favela-facade', FAVELA_FACADE, true), houses, { attributes: houseAttr }),
    ...favelaLifeMeshes(favelas.life),
    close,
    makeInstanced(tankGeo, flatMat(), tanks, { cast: false }),
    makeInstanced(boxGeo, flatMat(), [...own.foundations, ...walls]),
  ]
  return { meshes, close }
}

// The beach, its avenue and everything on them are planned in coast.js and drawn
// by coastMeshes.js. The palms and umbrellas that used to stand here drew this
// many numbers from the shared `rand` stream; burning the same count keeps the
// clouds and boats (built afterwards) exactly where they were, whatever the
// terrain does.
const LEGACY_BEACH_RAND_CALLS = 3070
function burnLegacyBeachRand() {
  for (let i = 0; i < LEGACY_BEACH_RAND_CALLS; i++) rand()
}

// The clouds are planned in clouds.js and drawn by Clouds.jsx, from their own stream. The flat-shaded puffs
// that used to be built here drew from the shared `rand` stream; drawing the same numbers keeps the boats
// (built afterwards) exactly where they were.
function burnLegacyCloudRand() {
  for (let i = 0; i < 38; i++) {
    rand(); rand(); rand()
    const n = 4 + Math.floor(rand() * 5)
    for (let k = 0; k < n * 5; k++) rand()
  }
  for (let k = 0; k < 7; k++) rand()
}

function buildBoats() {
  // (the same draws from the shared stream as ever, so the city behind doesn't move: x, z, heading, then
  // whether it's a sailboat)
  const sail = [], motor = []
  for (let i = 0; i < 26; i++) {
    const x = -2600 + rand() * 5000
    const z = 250 + rand() * 1600
    if (heightAt(x, z) > -3) continue
    const ry = rand() * 6
    const len = 9 + 5 * hash01(x, z)
    const boat = { x, y: -0.6, z, ry, sx: len / 10, sy: len / 10, sz: len / 10, c: '#f4f1ea' }
    ;(rand() < 0.6 ? sail : motor).push(boat)
  }
  const mat = propMaterial()
  mat.flatShading = false
  mat.side = THREE.DoubleSide
  return [makeInstanced(sailboatGeo(), mat, sail, { cast: false }), makeInstanced(motorboatGeo(), mat, motor, { cast: false })]
}
const hash01 = (x, z) => { const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return h - Math.floor(h) }

// the buildings' small parts only near the camera (buildingMeshes.js)
function BuildingDetail({ favelaDetail }) {
  useFrame(({ camera }) => {
    const { x, z } = camera.position
    updateBuildingDetail(x, z)
    favelaDetail.userData.update(x, z)
  })
  return null
}

function HangGliders() {
  const ref = useRef()
  const gliders = useMemo(
    () => Array.from({ length: 6 }, (_, i) => ({ r: 120 + i * 45, h: 420 + i * 55, s: 0.12 + rand() * 0.1, p: rand() * 6, c: pick(['#f2c230', '#e84a4a', '#2f9de0', '#e05aa0', '#1f9d55', '#ffffff']) })),
    []
  )
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    ref.current.children.forEach((m, i) => {
      const g = gliders[i]
      const a = t * g.s + g.p
      m.position.set(-2620 + Math.cos(a) * g.r, g.h - (Math.sin(t * 0.05 + i) * 40), -520 + Math.sin(a) * g.r * 0.7)
      m.rotation.set(0, -a, 0.35)
    })
  })
  return (
    <group ref={ref}>
      {gliders.map((g, i) => (
        <mesh key={i}>
          <coneGeometry args={[5, 1.2, 3]} />
          <meshStandardMaterial color={g.c} flatShading />
        </mesh>
      ))}
    </group>
  )
}

// grandstands along the south straight of the racetrack, facing the course
const STANDS_Z = JOCKEY.z + JOCKEY.b + 20
function addStandSolids() {
  for (const dx of [-48, 48]) {
    const x = JOCKEY.x + dx
    const y = heightAt(x, STANDS_Z)
    addSolid(x, STANDS_Z + 2, 80, 12, 0, y + 11, 'wall')
    addSolid(x, STANDS_Z - 8, 80, 8, 0, y + 6, 'wall')
  }
}

function JockeyStands() {
  const z = STANDS_Z
  return (
    <group>
      {[-48, 48].map((dx) => {
        const x = JOCKEY.x + dx
        const y = heightAt(x, z)
        return (
          <group key={dx} position={[x, y, z]}>
            <mesh position={[0, 5, 2]} castShadow>
              <boxGeometry args={[80, 12, 12]} />
              <meshStandardMaterial color="#e9e2d2" flatShading />
            </mesh>
            {/* tiered seating stepping down toward the track */}
            <mesh position={[0, 2.5, -8]} castShadow>
              <boxGeometry args={[80, 7, 8]} />
              <meshStandardMaterial color="#cfc6b4" flatShading />
            </mesh>
            {/* roof canopy */}
            <mesh position={[0, 12.5, -2]} castShadow>
              <boxGeometry args={[82, 0.8, 18]} />
              <meshStandardMaterial color="#8f9a8c" flatShading />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}

export default function City() {
  const { objects, props, beach, favelaProps, favelaDetail, trees, bikes, statics, tableware, peopleWorld, interiors } = useMemo(() => {
    resetSolids() // the builders below register what the rider collides with
    addStandSolids()
    const city = buildCity()
    const favelas = buildFavelas(city.favelas)
    const objects = [...city.meshes, ...favelas.meshes, ...(burnLegacyBeachRand(), []), ...(burnLegacyCloudRand(), []), ...buildBoats()]
    const greenery = buildTrees(city.coast, city.props)
    objects.push(...greenery.meshes)
    // night mode: the lamps' pools of light, on the ground the rider rides on
    const cp = city.coast.props
    const pools = planLightPools({ streetLights: city.props.lights, promenadeLamps: cp.lamps, seaLamps: cp.seaLamps, cityLamps: cp.cityLamps,
      parkLamps: [...greenery.parkLamps, ...fort().lamps, ...port().lamps, ...historic().lamps, ...lapa().lamps, ...cinelandia().lamps, ...flamengo().lamps, ...(santaTeresa()?.lamps || [])], favelaLamps: city.favelas.life.lampPoles, masts: cp.masts, towers: [...flamengo().towers, ...airport().masts] })
    const gn = { nx: 0, ny: 1, nz: 0 }
    for (const p of pools) {
      const y = groundAt(p.x, p.z, gn)
      p.y = Number.isFinite(y) ? y : heightAt(p.x, p.z)
      p.nx = gn.nx; p.ny = gn.ny; p.nz = gn.nz
    }
    objects.push(lightPoolMesh(pools))
    // the people: at the tables, on the benches and the beach, and walking about (people/)
    const life = city.favelas.life
    const squares = [...greenery.parks.types].map(([i, type]) => ({ x: CITY.x0 + ((i % cityCols) + 0.5) * CITY.cell, z: CITY.z0 + (Math.floor(i / cityCols) + 0.5) * CITY.cell, type }))
    const ft = fort() // the fort's café terrace and benches have their people too
    const pt = port() // and the port's: the square, the museum's pier, the samba at Pedra do Sal
    const hc = historic() // and the historic core's: Praça XV, the ferry queue, the Travessa do Comércio's bars
    const lp = lapa() // Lapa's nights: under the Arcos, along Mem de Sá, in the Circo Voador; the Selarón steps
    const cn = cinelandia() // Cinelândia: the bar's tables on the square, the Theatro's steps
    const fl = flamengo() // the Aterro's lawns and pitches, the MAM, the Pracinhas, the Glória's terrace
    const sv = santaTeresa() || { crowd: [], tables: [], chairs: [] } // the Largo dos Guimarães' bars
    const peopleWorld = makePeopleWorld({ tables: [...city.props.tables, ...life.tables, ...ft.tables, ...pt.tables, ...hc.tables, ...cn.tables, ...sv.tables], chairs: [...city.props.chairs, ...life.chairs, ...ft.chairs, ...pt.chairs, ...hc.chairs, ...cn.chairs, ...sv.chairs], kiosks: cp.kiosks, parks: squares })
    const statics = planStaticPeople({ chairs: [...city.props.chairs, ...life.chairs, ...ft.chairs], kioskChairs: cp.chairs, benches: [...greenery.parks.benches, ...ft.benches, ...pt.benches, ...hc.benches, ...lp.benches, ...cn.benches, ...fl.benches],
      beachChairs: cp.beachChairs, towels: cp.towels, nets: cp.nets, tents: cp.tents, waterline: peopleWorld.waterline(), crowd: [...pt.crowd, ...hc.crowd, ...lp.crowd, ...cn.crowd, ...fl.crowd, ...airport().crowd, ...sv.crowd] })
    const tableware = planTableware([...city.props.tables, ...life.tables, ...cp.tables, ...ft.tables, ...pt.tables, ...hc.tables, ...cn.tables, ...sv.tables], statics)
    if (import.meta.env.DEV) console.info(`People: ${statics.length} places to sit, lie or stand; ${tableware.length} bottles and glasses on the tables`)
    // the world's sounds: where the sea is, how green it is (audio/)
    const t0 = performance.now()
    ambience.setMap(planSoundscape({ trees: [...greenery.trees, ...city.favelas.life.trees] }))
    if (import.meta.env.DEV) console.info(`Soundscape planned in ${(performance.now() - t0).toFixed(0)} ms`)
    return { objects, favelaDetail: favelas.close, props: city.props, beach: city.beach, favelaProps: favelaStreamed(city.favelas.life), trees: [...greenery.trees, ...city.favelas.life.trees], bikes: [...city.props.motos, ...city.favelas.life.motos], statics, tableware, peopleWorld, interiors: city.interiors }
  }, [])
  return (
    <group>
      {objects.map((o, i) => (
        <primitive key={i} object={o} />
      ))}
      <StreetProps props={props} />
      <StreamedProps kinds={beach} />
      <StreamedProps kinds={favelaProps} />
      <ParkedBikes bikes={bikes} />
      <TreeField trees={trees} />
      <Clouds />
      <People statics={statics} tableware={tableware} world={peopleWorld} />
      <Interiors rooms={interiors} />
      <Landmarks />
      <HangGliders />
      <BuildingDetail favelaDetail={favelaDetail} />
      <JockeyStands />
    </group>
  )
}
