import { useMemo, useLayoutEffect } from 'react'
import * as THREE from 'three'
import { coastZ, MAP_SIZE, CITY as CITY_GRID, cityCols, cityRows, cityTop, cityFoot, cityPlaza, lagoaShoreDist, LAGOA, JOCKEY } from './terrain.js'
import { terrainGrid, TERRAIN_SEG as SEG } from './terrainGrid.js'
import { planStreets, pavingAt, KERB_RADIUS, CROSSWALK, CELL } from './streets.js'
import { GROUND_INSET } from './buildings.js'
import { SIDEWALK, ROAD, PARKING } from './streetGrid.js'
import { SPANS, N } from './coast.js'
import { PARK, parkType } from './parks.js'
import { toCoast } from './coastFrame.js'
import { favelaWorld } from './favelas/favelaWorld.js'
import { HOLE } from '../interiors/hole.js'
import { JARDIM_GROUND_GLSL } from './jardim.js'
import { patchGroundShader } from './ground/groundShader.js'
import { patchWetGround } from './ground/wetGround.js'
import { patchHillShader } from './hills/hillShader.js'
import { terrainAppearance } from './hills/terrainAppearance.js'


// Ground detail is drawn in the fragment shader on top of the vertex colours:
//  - the streets, along block edges with buildings on one side (see streets.js):
//    asphalt with patches and manholes, yellow centre lines on two-way streets,
//    white lane lines and arrows on one-way ones, zebra crossings and stop lines,
//    rounded kerbs, and sidewalks paved the way each neighbourhood paves them
//  - a paved plot under each block's buildings, grass on the blocks left as squares
//  - the Jockey Club racetrack west of the lagoon
//  - the lagoon's perimeter: stone edge, park with a cycle path, ring avenue
//  - nothing inside the seafront's footprint: the beach and the avenue are
//    their own meshes (coastMeshes.js), so the ground under them is cut away
// Per-vertex inputs: `aGround` (x = city mask, y = beach mask),
// `aHill` (hill and canopy coverage and summit rock),
// `aLake` (x = metres from the lagoon's waterline, y = mask for the flat shore)
// and `aCoast` (shore coordinates t, n; see coastFrame.js). `uStreetPlan` starts
// with one texel per junction, its N, E, S, W arms in r, g, b, a: 0 no street,
// 0.5 a street, 1 a street with a zebra. Four rows describe the grid lines
// (row 0 north–south, row 1 east–west): r = main street,
// g = one-way, b = direction; rows 2 and 3 the same lines' shape: r = half
// width × 20, g = (parking side + 1) × 100, b = lanes each way × 50. The
// remaining rows store one texel per block: r = buildings, g = footprint / 40 m,
// b = square, a = paving style.
const MAX_FOOT = 40
const f = (v) => v.toFixed(2)
const JUNCTION_ROWS = cityRows + 1
const BLOCK_ROW = JUNCTION_ROWS + 4
const PLAN_WIDTH = Math.max(cityCols, cityRows) + 1
const GROUND_FUNCS = /* glsl */ `
  uniform sampler2D uStreetPlan;
  uniform vec2 uCityOrigin;
  uniform float uCell;
  uniform vec2 uGrid;
  varying vec2 vGround;
  varying vec2 vLake;
  varying vec2 vCoast;

  vec4 streetLine(float index, int row) {
    return texelFetch(uStreetPlan, ivec2(int(index), ${JUNCTION_ROWS} + row), 0);
  }

  // hash without sin(), which loses precision at city-sized coordinates on some GPUs
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), u = fract(p);
    u = u * u * (3.0 - 2.0 * u);
    return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  // 1 between a and b, antialiased over w
  float band(float x, float a, float b, float w) {
    return smoothstep(a - w * 0.5, a + w * 0.5, x) - smoothstep(b - w * 0.5, b + w * 0.5, x);
  }
  // a painted line of width w at distance d from its middle: never thinner than
  // a pixel on screen, and as faint as the share of the pixel it really covers,
  // so lines stay visible far up the road instead of shimmering or vanishing
  float paintLine(float d, float w, float px) {
    float lw = max(w, px);
    return (1.0 - smoothstep(lw * 0.5 - px * 0.5, lw * 0.5 + px * 0.5, d)) * min(1.0, w / px);
  }
  // dashes along a line, blending to their average once they're too short on screen to resolve
  float dashes(float along, float period, float on, float px) {
    return mix(step(1.0 - on, fract(along / period)), on, smoothstep(period * 0.2, period * 0.5, px));
  }
  // stripes of the given period and duty, fading to their average when too fine to draw
  float stripes(float x, float period, float duty, float px) {
    float w = px / period;
    float t = abs(fract(x / period) - 0.5);
    float s = 1.0 - smoothstep(duty * 0.5 - w * 0.5, duty * 0.5 + w * 0.5, t);
    return mix(s, duty, smoothstep(0.3, 0.6, w));
  }

  // Sidewalk paving: u runs along the street, v in from the kerb (metres).
  vec3 pavement(float u, float v, float style, float px) {
    vec3 WHITE = vec3(0.58, 0.56, 0.51), BLACK = vec3(0.075, 0.075, 0.085), KERB = vec3(0.47, 0.46, 0.43);
    float grain = 1.0 - smoothstep(0.012, 0.04, px);
    float pattern = 1.0 - smoothstep(0.15, 0.45, px); // fine motifs blur to their average beyond this
    vec3 c;
    if (style > 2.5) {
      // concrete slabs with sawn joints
      vec2 slab = floor(vec2(u / 1.2, v / 0.9));
      c = vec3(0.50, 0.48, 0.44) * (0.94 + 0.08 * hash12(slab));
      float ju = abs(fract(u / 1.2 + 0.5) - 0.5) * 1.2, jv = abs(fract(v / 0.9 + 0.5) - 0.5) * 0.9;
      c *= 1.0 - 0.3 * (1.0 - smoothstep(0.015, 0.03, min(ju, jv))) * grain;
    } else {
      // pedra portuguesa: a white field of small stones, a black band along the kerb
      float ink = band(v, 0.2, 0.5, px);
      if (style > 1.5) {
        // Ipanema and Leblon: rows of black diamonds
        vec2 g = abs(fract(vec2(u, v - 0.8) / 0.9) - 0.5);
        float diamond = 1.0 - smoothstep(0.26 - px * 0.6, 0.26 + px * 0.6, g.x + g.y);
        ink = max(ink, mix(0.27, diamond, pattern) * smoothstep(0.7, 0.75, v));
      } else if (style > 0.5) {
        // Copacabana: a border of black and white squares inside the kerb band
        float chk = mod(floor(u / 0.3) + floor((v - 0.7) / 0.3), 2.0);
        ink = max(ink, mix(0.5, chk, pattern) * band(v, 0.7, 1.3, px));
      }
      c = mix(WHITE, BLACK, ink);
      if (grain > 0.0 && uGroundReady_pavers == 0.0) {
        // each stone a little lighter or darker, with dark joints between them
        vec2 sp = vec2(u, v) / 0.11;
        sp.y += hash12(vec2(floor(sp.x), 7.0)); // each course of stones laid at its own offset
        vec2 id = floor(sp), e = fract(sp);
        float edge = min(min(e.x, 1.0 - e.x), min(e.y, 1.0 - e.y));
        c *= 1.0 + (0.18 * (hash12(id) - 0.5) - 0.28 * (1.0 - smoothstep(0.0, 0.2, edge))) * grain;
      }
    }
    // the granite kerb stone
    c = mix(c, KERB * (0.95 + 0.1 * hash12(floor(vec2(u, 0.0) / 0.9))), 1.0 - smoothstep(0.17 - px * 0.5, 0.17 + px * 0.5, v));
    return c;
  }

  // The same masks that tint the paving select its surface maps.
  vec3 pavingMasks(float style, float kerb) {
    float concrete = step(2.5, style);
    return vec3((1.0 - concrete) * (1.0 - kerb), concrete * (1.0 - kerb), kerb);
  }
  vec4 pavingDetail(GroundUV uv, float macro, vec3 weights) {
    vec4 detail = NO_GROUND_DETAIL;
    if (weights.x > 0.0) detail += weights.x * (ground_pavers(uv, macro) - NO_GROUND_DETAIL);
    if (weights.y > 0.0) detail += weights.y * (ground_concrete(uv, macro) - NO_GROUND_DETAIL);
    if (weights.z > 0.0) detail += weights.z * (ground_granite(uv, macro) - NO_GROUND_DETAIL);
    return detail;
  }
`

const GROUND_FRAG = /* glsl */ `
  vec2 vXZ = vHillPosition.xz;
  // a shop's room you can walk into (interiors/): its floor is there, not the ground
  #if defined(COAST_CUT) || defined(ROOM_CUT)
  {
    vec2 rd = vXZ - uRoomFloor.xy;
    if (abs(rd.x * uRoomTurn.x - rd.y * uRoomTurn.y) < uRoomFloor.z && abs(rd.x * uRoomTurn.y + rd.y * uRoomTurn.x) < uRoomFloor.w) discard;
  }
  #endif
  // the seafront's own meshes cover this
  #ifdef COAST_CUT
  if (vCoast.y > ${f(N.sea + 0.5)} && vCoast.y < ${f(N.end - 0.02)} && (${SPANS.map((sp) => `(vCoast.x > ${f(sp.t0)} && vCoast.x < ${f(sp.t1)})`).join(' || ')})) discard;
  #endif
  float px = max(fwidth(vXZ.x), fwidth(vXZ.y)); // metres per pixel
  float fine = 1.0 - smoothstep(0.4, 1.2, px);  // fades small details (cracks, manholes) with distance
  float paintFade = 1.0 - smoothstep(4.0, 9.0, px); // and, much further out, the paint
  // metres per pixel along each axis: looking down a street a pixel spans metres along it
  // but centimetres across, so lines along it are sized by the one and dashes by the other
  vec2 pxAxis = vec2(length(vec2(dFdx(vXZ.x), dFdy(vXZ.x))), length(vec2(dFdx(vXZ.y), dFdy(vXZ.y))));
  vec3 ASPHALT = vec3(0.125, 0.123, 0.13);
  vec3 PAVING = vec3(0.46, 0.43, 0.38);
  vec3 GRASS = vec3(0.09, 0.22, 0.05);
  vec3 PAINT = vec3(0.72, 0.72, 0.68);
  vec3 YELLOW = vec3(0.78, 0.52, 0.06);
  float cityMask = smoothstep(0.35, 0.65, vGround.x);
  float macro = groundUV.fade > 0.0 ? vnoise(vXZ * 0.21 + 7.2) : 0.5;
  float beachMask = smoothstep(0.3, 0.7, vGround.y);
  if (beachMask > 0.0) {
    // Sand beyond the deck meshes, including the shore around Arpoador.
    groundDetail = mix(NO_GROUND_DETAIL, ground_sand(groundUV, macro), beachMask);
    diffuseColor.rgb *= groundDetail.x;
  }

  vec2 cg = (vXZ - uCityOrigin) / uCell;
  vec2 cid = floor(cg);
  if (cityMask > 0.0 && cid.x >= 0.0 && cid.y >= 0.0 && cid.x < uGrid.x && cid.y < uGrid.y) {
    vec2 cf = cg - cid;
    vec4 info = texelFetch(uStreetPlan, ivec2(cid) + ivec2(0, ${BLOCK_ROW}), 0);
    float built = step(0.5, info.r);

    // the nearest junction, and whether the streets through it run on this side
    vec2 J = floor(cg + 0.5);
    vec2 o = (cg - J) * uCell; // metres from the junction's centre
    vec2 ao = abs(o);
    vec4 jn = texelFetch(uStreetPlan, ivec2(J), 0);
    float armV = step(0.25, o.y < 0.0 ? jn.r : jn.b); // the north–south street
    float armH = step(0.25, o.x < 0.0 ? jn.a : jn.g); // the east–west street
    // the shape of the two streets through it: x the north–south one, y the east–west
    vec4 gV = streetLine(J.x, 2);
    vec4 gH = streetLine(J.y, 3);
    vec2 hw = vec2(gV.r, gH.r) * (255.0 / 20.0); // half widths of the asphalt

    // metres in from the kerb (negative out on the road), corners rounded
    vec2 q = vec2(armV > 0.5 ? ao.x - hw.x : 99.0, armH > 0.5 ? ao.y - hw.y : 99.0);
    vec2 qc = ${f(KERB_RADIUS)} - q;
    float inner = (qc.x > 0.0 && qc.y > 0.0) ? ${f(KERB_RADIUS)} - length(qc) : min(q.x, q.y);
    float walkW = ${f(SIDEWALK)} + ${f(GROUND_INSET)} * built; // on under the set-back shopfronts
    float road = 1.0 - smoothstep(-px * 0.5, px * 0.5, inner);
    float walk = (1.0 - road) * (1.0 - smoothstep(walkW - px * 0.5, walkW + px * 0.5, inner));

    vec3 ground = diffuseColor.rgb;
    vec4 cityDetail = NO_GROUND_DETAIL;
    vec3 weights = vec3(0.0);
    float playgroundSand = 0.0;
    float style = floor(info.a * 255.0 / 64.0 + 0.5);
    if (built > 0.5) {
      // paved plot, shaded where it meets the buildings
      float rnd = hash12(cid);
      ground = mix(vec3(0.36, 0.33, 0.29), vec3(0.44, 0.41, 0.36), rnd);
      weights.y = 1.0;
      vec2 pq = abs(cf - 0.5) * uCell - info.g * ${(MAX_FOOT / 2).toFixed(1)};
      ground *= mix(0.6, 1.0, smoothstep(0.0, 4.0, max(pq.x, pq.y)));
      // in front of the buildings where no street runs (facing the seafront), more sidewalk
      vec2 e = min(cf, 1.0 - cf) * uCell;
      if (min(e.x, e.y) < ${f(ROAD.avenue + SIDEWALK + 0.5)}) {
        ground = pavement(e.x < e.y ? vXZ.y : vXZ.x, 8.0 + mod(min(e.x, e.y), 1.0), style, px);
        weights = pavingMasks(style, 0.0);
      }
    } else if (info.b > 0.75) {
      // a square (see parks.js, whose parkPaving() this mirrors): stone paths
      // and a paved middle through mown lawns, a sand pit for the playground
      float ptype = floor((info.b * 255.0 - 200.0) / 20.0 + 0.5);
      vec2 lp = (cf - 0.5) * uCell;
      float r = length(lp);
      float pd;
      if (ptype < 0.5) pd = min(min(abs(lp.x), abs(lp.y)) - ${f(PARK.path)}, r - ${f(PARK.plaza[0])});
      else if (ptype < 1.5) pd = min(min(abs(lp.x - lp.y), abs(lp.x + lp.y)) * 0.7071 - ${f(PARK.path)}, r - ${f(PARK.plaza[1])});
      else {
        pd = abs(r - ${f(PARK.ring)}) - ${f(PARK.ringHalf)};
        if (r > ${f(PARK.ring)}) pd = min(pd, min(abs(lp.x), abs(lp.y)) - ${f(PARK.ringHalf)});
      }
      vec3 lawn = GRASS * (0.82 + 0.36 * vnoise(vXZ * 0.35)) * (0.94 + 0.08 * step(0.5, fract((lp.x + 40.0) / 2.5)));
      if (ptype > 1.5) {
        vec2 sp = abs(lp - vec2(${f(PARK.playground[0])}, ${f(PARK.playground[1])}));
        float pit = 1.0 - smoothstep(${f(PARK.playground[2])} - px, ${f(PARK.playground[2])} + px, max(sp.x, sp.y));
        lawn = mix(lawn, vec3(0.62, 0.53, 0.38) * (0.9 + 0.2 * vnoise(vXZ * 3.0)), pit);
        playgroundSand = pit;
      }
      vec3 paved = pavement(vXZ.x, 8.0 + mod(vXZ.y, 64.0), style, px);
      float lawnMask = smoothstep(-px * 0.5, px * 0.5, pd);
      float border = step(${f(PARK.half)}, max(abs(lp.x), abs(lp.y)));
      ground = mix(paved, lawn, lawnMask);
      // a granite edge where the lawn meets the path
      float edge = band(pd, 0.0, 0.15, px) * (1.0 - smoothstep(0.2, 0.5, px));
      ground = mix(ground, vec3(0.5, 0.49, 0.46), edge);
      // round the square, a band of paving out to the sidewalk
      ground = mix(ground, paved, border);
      weights = pavingMasks(style, 0.0) * (1.0 - lawnMask);
      weights = mix(mix(weights, vec3(0.0, 0.0, 1.0), edge), pavingMasks(style, 0.0), border);
      playgroundSand *= lawnMask * (1.0 - edge) * (1.0 - border);
    } else if (info.b > 0.25) {
      // a forecourt between the last buildings and the seafront avenue, paved over
      ground = pavement(vXZ.x, 8.0 + mod(vXZ.y, 64.0), style, px);
      weights = pavingMasks(style, 0.0);
    }

    if (walk > 0.001) {
      float u = q.x < q.y ? vXZ.y : vXZ.x;
      ground = mix(ground, pavement(u, inner, style, px), walk);
      float kerb = 1.0 - smoothstep(0.17 - px * 0.5, 0.17 + px * 0.5, inner);
      weights = mix(weights, pavingMasks(style, kerb), walk);
      playgroundSand *= 1.0 - walk;
    }
    if (road < 0.999 && groundUV.fade > 0.0) {
      cityDetail = pavingDetail(groundUV, macro, weights);
      if (playgroundSand > 0.0) cityDetail += playgroundSand * (ground_sand(groundUV, macro) - NO_GROUND_DETAIL);
      ground *= cityDetail.x;
    }

    float dampPatch = 0.0;
    if (uWet > 0.0 && (road > 0.001 || dot(weights, vec3(1.0)) > 0.0)) {
      dampPatch = wetPatch(vXZ, px);
      groundWetness = dampPatch * dot(weights, vec3(1.0, 0.84, 0.95)) * (1.0 - road) * cityMask;
    }
    if (road > 0.001) {
      // worn and patched in broad strokes, with the aggregate's grain up close (which also breaks up banding in the dark)
      vec3 asphalt = ASPHALT * (0.86 + 0.28 * vnoise(vXZ * 0.15));
      asphalt *= 1.0 + 0.22 * (hash12(floor(vXZ * 30.0)) - 0.5) * (1.0 - smoothstep(0.01, 0.04, px));
      float paint = 0.0, yellow = 0.0;
      float repair = 0.0, worn = 0.0, cover = 0.0;
      float dryTracks = 0.0;
      bool inV = armV > 0.5 && ao.x < hw.x;
      bool inH = armH > 0.5 && ao.y < hw.y;
      if (inV != inH) {
        // on one street, away from the junction box: across it and along it
        float lat = inV ? o.x : o.y;
        float along = inV ? o.y : o.x;
        float aa = abs(along);
        float ak = aa - (inV ? hw.y : hw.x); // metres past the kerb line of the street this one meets
        float pxL = inV ? pxAxis.x : pxAxis.y, pxA = inV ? pxAxis.y : pxAxis.x; // across and along the street
        vec4 st = streetLine(inV ? J.x : J.y, inV ? 0 : 1);
        vec4 sg = inV ? gV : gH;
        float sh = inV ? hw.x : hw.y;
        float major = step(0.5, st.r), oneWay = step(0.5, st.g), dir = st.b > 0.5 ? 1.0 : -1.0;
        // the parking strip along one kerb, and the traffic lanes in the rest (lo to hi across)
        float park = floor(sg.g * 2.55 + 0.5) - 1.0;
        float nLanes = floor(sg.b * 5.1 + 0.5);
        float lo = -sh + (park < -0.5 ? ${f(PARKING)} : 0.0);
        float hi = sh - (park > 0.5 ? ${f(PARKING)} : 0.0);
        float mid = (lo + hi) * 0.5;
        // traffic on this side heads into the junction: all of a one-way street,
        // or the right-hand side of a two-way one
        float approach = oneWay > 0.5 ? step(along * dir, 0.0) : step(0.0, (inV ? 1.0 : -1.0) * (lat - mid) * along);
        // a different stretch of asphalt for each block's length of street
        vec2 seg = vec2(inV ? J.x : J.y, (inV ? J.y : J.x) * 2.0 + step(0.0, along)) + (inV ? 0.0 : 500.0);
        float h1 = hash12(seg), h2 = hash12(seg + 17.3), h3 = hash12(seg + 41.9);

        // a patch of newer, darker asphalt, and a crack sealed with tar
        float patchA = 2.5 + h1 * 6.0;
        repair = step(0.45, h2) * band(ak, patchA, patchA + 2.0 + h3 * 4.0, px) * band(lat * sign(h3 - 0.5), 0.2, 1.4 + h1 * 2.4, px);
        asphalt *= 1.0 - 0.28 * repair;
        float laneWidth = (hi - lo) / (nLanes * mix(2.0, 1.0, oneWay));
        dryTracks = tyreWear(lat - lo, laneWidth, pxL) * step(lo, lat) * step(lat, hi) * smoothstep(0.0, 4.0, ak);
        worn = dryTracks * (0.35 + 0.65 * macro) * uGroundReady_asphalt;
        float crack = abs(lat - (h2 - 0.5) * 5.0 - 0.6 * sin(aa * 0.7 + h1 * 6.3) - 0.2 * sin(aa * 2.3));
        asphalt *= 1.0 - 0.25 * (1.0 - smoothstep(0.02, 0.02 + px, crack)) * step(0.7, h3) * fine;
        // a manhole cover in the middle of each stretch, out in the traffic lanes
        float mh = length(vec2(ak - 9.5 - h1 * 3.0, lat - mid - (h2 > 0.5 ? 1.5 : -1.5)));
        cover = (1.0 - smoothstep(0.34, 0.34 + px, mh)) * step(0.3, h3) * fine;
        asphalt = mix(asphalt, vec3(0.13, 0.12, 0.11) * (0.8 + 0.4 * step(0.5, fract((lat + aa) * 6.0))), cover);
        asphalt *= 1.0 - 0.5 * band(mh, 0.34, 0.4, px) * step(0.3, h3) * fine;

        // zebra crossing and stop line, where this arm of the junction has one
        float zebra = step(0.75, inV ? (along < 0.0 ? jn.r : jn.b) : (along < 0.0 ? jn.a : jn.g));
        float bars = stripes(lat + 0.25, 1.0, 0.5, pxL) * (1.0 - smoothstep(sh - 0.4, sh - 0.4 + pxL, abs(lat)));
        paint = max(paint, zebra * band(ak, ${f(CROSSWALK.from)}, ${f(CROSSWALK.to)}, pxA) * bars);
        paint = max(paint, zebra * approach * band(ak, ${f(CROSSWALK.stop)}, ${f(CROSSWALK.stop + 0.4)}, pxA) * (1.0 - smoothstep(sh - 0.25, sh - 0.25 + pxL, abs(lat))));

        // lane markings, stopping short of the junction
        float lanes = step(${f(CROSSWALK.stop + 1.2)}, ak) * (1.0 - smoothstep(4.0, 9.0, pxL));
        // a thin white line along the parking strip
        if (park != 0.0) paint = max(paint, 0.75 * lanes * paintLine(abs(lat - (park > 0.0 ? hi : lo)), 0.1, pxL));
        if (oneWay > 0.5) {
          // dashed white lines between the lanes, and an arrow in each before the junction
          float lw = (hi - lo) / nLanes;
          for (int k = 1; k < 3; k++) {
            if (float(k) < nLanes) paint = max(paint, lanes * paintLine(abs(lat - lo - float(k) * lw), 0.12, pxL) * dashes(along, 6.0, 0.45, pxA));
          }
          float li = clamp(floor((lat - lo) / lw), 0.0, nLanes - 1.0);
          float s = 10.9 - ak, w = abs(lat - lo - (li + 0.5) * lw);
          float arrow = band(s, 0.0, 2.3, pxA) * (1.0 - smoothstep(0.09, 0.09 + pxL, w));
          arrow = max(arrow, band(s, 2.2, 3.4, pxA) * (1.0 - smoothstep(0.42 * (3.4 - s) / 1.2, 0.42 * (3.4 - s) / 1.2 + pxL, w)));
          paint = max(paint, arrow * approach * step(lo, lat) * step(lat, hi) * (1.0 - smoothstep(0.6, 2.0, px)));
        } else {
          float c = abs(lat - mid);
          if (major > 0.5) {
            // two solid yellow lines down the middle of a main street
            yellow = lanes * max(paintLine(abs(c - 0.13), 0.12, pxL), paintLine(c, 0.38, pxL) * smoothstep(0.3, 0.6, pxL) * 0.6);
          } else {
            yellow = lanes * paintLine(c, 0.12, pxL) * dashes(along, 7.0, 0.5, pxA);
          }
          // dashed white lines between the lanes going the same way
          float side = lat > mid ? hi - mid : mid - lo;
          for (int k = 1; k < 3; k++) {
            if (float(k) < nLanes) paint = max(paint, lanes * paintLine(abs(c - float(k) * side / nLanes), 0.12, pxL) * dashes(along, 6.0, 0.45, pxA));
          }
        }
      }
      vec4 roadDetail = groundRoad(groundUV, macro, repair);
      asphalt *= mix(roadDetail.x * (1.0 - 0.19 * worn), 1.0, cover);
      roadDetail.w -= 0.10 * worn;
      // paint wears: lighter where the tyres run
      float wear = 0.8 + 0.2 * hash12(floor(vXZ * 4.0));
      asphalt = mix(asphalt, PAINT * wear, paint);
      asphalt = mix(asphalt, YELLOW * wear, yellow);
      // the kerb's shadow along the gutter
      asphalt *= 1.0 - 0.45 * (1.0 - smoothstep(-0.25, -0.02, inner));
      ground = mix(ground, asphalt, road);
      roadDetail.yzw *= (1.0 - 0.72 * max(paint, yellow)) * (1.0 - cover);
      cityDetail = mix(cityDetail, roadDetail, road);
      if (uWet > 0.0) {
        bool vertical = q.x < q.y;
        float gutterAlong = (vertical ? vXZ.y : vXZ.x) + 13.7 * (vertical ? J.x : J.y)
          + 23.0 * step(0.0, vertical ? o.x : o.y);
        vec2 gutter = wetGutter(gutterAlong, -inner, px, dampPatch);
        float bare = (1.0 - 0.65 * max(paint, yellow)) * (1.0 - cover) * road * cityMask;
        groundWetness += min(1.0, (0.10 + 0.90 * dampPatch) * (1.0 - 0.42 * dryTracks) + gutter.x) * bare;
        groundPuddle = gutter.y * bare;
      }
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, ground, cityMask);
    groundDetail = mix(groundDetail, cityDetail, cityMask);
    // Bare lots at the city edge keep their scrub. Authored plots and streets
    // take precedence over the hill layer even where their masks overlap.
    hillCover *= 1.0 - cityMask * max(max(built, step(0.25, info.b)), road + walk);
  }

  // Jockey Club: sand course outside, turf course inside, striped infield
  vec2 jq = (vXZ - vec2(${JOCKEY.x.toFixed(1)}, ${JOCKEY.z.toFixed(1)})) / vec2(${JOCKEY.a.toFixed(1)}, ${JOCKEY.b.toFixed(1)});
  float js = length(jq);
  if (cityMask > 0.0 && js < 1.3 && js > 0.001) {
    float jd = (1.0 - js) * js / length(jq / vec2(${JOCKEY.a.toFixed(1)}, ${JOCKEY.b.toFixed(1)})); // metres inside the outer rail
    vec3 jc = vec3(0.10, 0.27, 0.07) * (0.93 + 0.07 * step(0.5, fract(vXZ.x / 14.0)));
    float track = band(jd, 3.0, 17.0, px * 2.0);
    vec4 sand = track > 0.0 ? ground_sand(groundUV, macro) : NO_GROUND_DETAIL;
    jc = mix(jc, vec3(0.50, 0.38, 0.24) * sand.x, track);
    jc = mix(jc, vec3(0.14, 0.33, 0.09), smoothstep(20.0 - px, 20.0 + px, jd) * (1.0 - smoothstep(32.0 - px, 32.0 + px, jd)));
    float rail = min(min(abs(jd - 3.0), abs(jd - 17.0)), min(abs(jd - 20.0), abs(jd - 32.0)));
    float railPaint = (1.0 - smoothstep(0.35, 0.35 + px, rail)) * fine;
    jc = mix(jc, vec3(0.75), railPaint);
    jc = mix(PAVING * 0.9, jc, smoothstep(-px, px, jd));
    float jockeyMask = cityMask * smoothstep(-12.0, -9.0, jd);
    diffuseColor.rgb = mix(diffuseColor.rgb, jc, jockeyMask);
    groundDetail = mix(groundDetail, mix(NO_GROUND_DETAIL, sand, track * (1.0 - railPaint)), jockeyMask);
    if (uWet > 0.0) { groundWetness *= 1.0 - jockeyMask; groundPuddle *= 1.0 - jockeyMask; }
    hillCover *= 1.0 - jockeyMask;
  }

  // Jardim Botânico (jardim.js): saibro paths (the garden's reddish gravel) through
  // mown lawns, a granite edge round the lake, and a pavement round the wall
  vec2 jp = jardimLocal(vXZ);
  float jw = jardimDist(jp);
  if (jw < 6.0) {
    float jpd = jPath(jp), jl = jLake(jp);
    vec3 lawn = GRASS * 1.08 * (0.82 + 0.3 * vnoise(vXZ * 0.3)) * (0.95 + 0.07 * step(0.5, fract(jp.x / 3.0)));
    vec3 saibro = vec3(0.56, 0.40, 0.28) * (0.9 + 0.12 * vnoise(vXZ * 2.5)) * (0.96 + 0.08 * hash12(floor(vXZ * 9.0)));
    vec3 jc = mix(saibro, lawn, smoothstep(-px * 0.5, px * 0.5, jpd));
    // a little darker under the lawn's edge, where the gravel is kicked
    jc *= 1.0 - 0.12 * band(jpd, -0.4, 0.0, px);
    float granite = 1.0 - smoothstep(0.6 - px, 0.6 + px, abs(jl - 0.3));
    float sidewalk = smoothstep(-px, px, jw);
    float garden = 1.0 - smoothstep(5.0, 6.0, jw);
    jc = mix(jc, vec3(0.52, 0.5, 0.46), granite);
    jc = mix(jc, pavement(vXZ.x, 8.0 + mod(vXZ.y, 64.0), 3.0, px), sidewalk);
    vec4 detail = pavingDetail(groundUV, macro, vec3(0.0, sidewalk, granite * (1.0 - sidewalk)));
    diffuseColor.rgb = mix(diffuseColor.rgb, jc * detail.x, garden);
    groundDetail = mix(groundDetail, detail, garden);
    if (uWet > 0.0) {
      groundWetness = mix(groundWetness, 0.7 * wetPatch(vXZ, px) * max(sidewalk, granite), garden);
      groundPuddle *= 1.0 - garden;
    }
    hillCover *= 1.0 - garden;
  }

  // Lagoa perimeter, by distance from the waterline: stone edge, park with a
  // reddish cycle path, the ring avenue, then a pavement where the city starts
  float ld = vLake.x;
  float lakeMask = smoothstep(0.35, 0.65, vLake.y) * smoothstep(-1.5, 0.5, ld) * (1.0 - smoothstep(41.0, 42.5, ld));
  if (lakeMask > 0.0) {
    vec3 lg = GRASS * (0.92 + 0.16 * fract(sin(dot(floor(vXZ / 9.0), vec2(12.9898, 78.233))) * 43758.5453));
    float edge = 1.0 - smoothstep(2.5 - px, 3.5 + px, ld);
    float cycle = 1.0 - smoothstep(1.5 - px, 1.5 + px, abs(ld - 10.5));
    vec4 stone = edge > 0.0 ? ground_granite(groundUV, macro) : NO_GROUND_DETAIL;
    lg = mix(lg, vec3(0.50, 0.47, 0.40) * stone.x, edge);
    float avenue = smoothstep(28.0 - px, 28.0 + px, ld) * (1.0 - smoothstep(38.0 - px, 38.0 + px, ld));
    vec2 lc = vXZ - vec2(${LAGOA.x.toFixed(1)}, ${LAGOA.z.toFixed(1)});
    float lap = atan(lc.y, lc.x) * ${LAGOA.rMean.toFixed(1)}; // roughly metres around the lake
    float ldash = (1.0 - smoothstep(0.18, 0.18 + px, abs(ld - 33.0))) * step(0.5, fract(lap / 7.0)) * fine;
    vec4 roadDetail = max(avenue, cycle) > 0.0 ? ground_asphalt(groundUV, macro) : NO_GROUND_DETAIL;
    lg = mix(lg, vec3(0.42, 0.22, 0.15) * roadDetail.x, cycle);
    lg = mix(lg, mix(ASPHALT * roadDetail.x, YELLOW, ldash), avenue);
    float sidewalk = smoothstep(38.0 - px, 38.0 + px, ld);
    vec4 slabs = sidewalk > 0.0 ? ground_concrete(groundUV, macro) : NO_GROUND_DETAIL;
    lg = mix(lg, PAVING * slabs.x, sidewalk);
    diffuseColor.rgb = mix(diffuseColor.rgb, lg, lakeMask);
    roadDetail.yzw *= 1.0 - 0.72 * ldash;
    vec4 detail = mix(mix(NO_GROUND_DETAIL, stone, edge), roadDetail, max(avenue, cycle));
    groundDetail = mix(groundDetail, mix(detail, slabs, sidewalk), lakeMask);
    if (uWet > 0.0) {
      float dampPatch = wetPatch(vXZ, px);
      vec2 gutter = wetGutter(lap + step(33.0, ld) * 23.0, min(ld - 28.0, 38.0 - ld), px, dampPatch);
      float roadWet = avenue * (1.0 - 0.65 * ldash);
      groundWetness = mix(groundWetness, dampPatch * max(max(edge, cycle), sidewalk * 0.86)
        + roadWet * min(1.0, 0.10 + 0.90 * dampPatch + gutter.x), lakeMask);
      groundPuddle = mix(groundPuddle, gutter.y * roadWet, lakeMask);
    }
    hillCover *= 1.0 - lakeMask;
  }

`

export default function Terrain() {
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE, SEG, SEG)
    g.rotateX(-Math.PI / 2)
    const pos = g.attributes.position
    const { normals, colors, hills, ground } = terrainAppearance()
    const coast = new Float32Array(pos.count * 2)
    const sc = {}
    const lake = new Float32Array(pos.count * 2)
    // the same heights the rider and camera collide with (see collide.js)
    const heights = terrainGrid()
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), y = heights[i]
      pos.setY(i, y)
      const d = coastZ(x) - z
      const ld = lagoaShoreDist(x, z)
      lake[i * 2] = Math.max(-40, Math.min(120, ld))
      if (ld < 75 && y < 5 && y > -5) lake[i * 2 + 1] = 1
      // shore coordinates near the seafront, so the shader can cut the ground away under it
      if (x > -1300 && x < 1170 && Math.abs(d) < 170) {
        toCoast(x, z, sc)
        coast[i * 2] = sc.ok ? sc.t : -1e4
        coast[i * 2 + 1] = sc.ok ? sc.n : -1e4
      } else {
        coast[i * 2] = -1e4
        coast[i * 2 + 1] = -1e4
      }
    }
    g.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    g.setAttribute('aHill', new THREE.BufferAttribute(hills, 3))
    g.setAttribute('aGround', new THREE.BufferAttribute(ground, 2))
    g.setAttribute('aCoast', new THREE.BufferAttribute(coast, 2))
    g.setAttribute('aLake', new THREE.BufferAttribute(lake, 2))
    // Triangles near the seafront go last, in their own group drawn with the
    // material that cuts the ground away under the beach and avenue. A shader
    // that can discard costs the GPU its early depth test, so the rest of the
    // terrain keeps the plain one.
    const index = g.index.array
    const plain = [], cut = []
    const nearCoast = (v) => {
      const t = coast[v * 2], n = coast[v * 2 + 1]
      return n > N.sea - 20 && n < N.end + 20 && SPANS.some((sp) => t > sp.t0 - 20 && t < sp.t1 + 20)
    }
    for (let k = 0; k < index.length; k += 3) {
      const tri = [index[k], index[k + 1], index[k + 2]]
      ;(tri.some(nearCoast) ? cut : plain).push(...tri)
    }
    g.setIndex([...plain, ...cut])
    g.clearGroups()
    g.addGroup(0, plain.length, 0)
    g.addGroup(plain.length, cut.length, 1)
    return g
  }, [])

  const { material, streetPlan } = useMemo(() => {
    // Share a sampler so the six surface sets, environment, and two shadow
    // cascades fit within WebGL2's minimum of 16 fragment texture units.
    const planHeight = BLOCK_ROW + cityRows
    const streetPlan = new THREE.DataTexture(new Uint8Array(PLAN_WIDTH * planHeight * 4), PLAN_WIDTH, planHeight)
    const make = (cut) => {
      const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 })
      if (cut === 'coast') material.defines = { COAST_CUT: '' }
      if (cut === 'room') material.defines = { ROOM_CUT: '' }
      material.onBeforeCompile = (shader, renderer) => {
        shader.uniforms.uRoomFloor = HOLE.floor
        shader.uniforms.uRoomTurn = HOLE.floorTurn
        shader.uniforms.uStreetPlan = { value: streetPlan }
        shader.uniforms.uCityOrigin = { value: new THREE.Vector2(CITY_GRID.x0, CITY_GRID.z0) }
        shader.uniforms.uCell = { value: CITY_GRID.cell }
        shader.uniforms.uGrid = { value: new THREE.Vector2(cityCols, cityRows) }
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec2 aGround;\nattribute vec2 aLake;\nattribute vec2 aCoast;\nvarying vec2 vGround;\nvarying vec2 vLake;\nvarying vec2 vCoast;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = aGround;\nvLake = aLake;\nvCoast = aCoast;')
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec4 uRoomFloor;\nuniform vec4 uRoomTurn;\n' + GROUND_FUNCS + JARDIM_GROUND_GLSL)
          .replace('#include <color_fragment>', '#include <color_fragment>\n' + GROUND_FRAG)
        patchGroundShader(shader, renderer, ['asphalt', 'asphalt_patch', 'pavers', 'granite', 'concrete', 'sand'])
        patchHillShader(shader)
        patchWetGround(shader, renderer, true)
      }
      material.customProgramCacheKey = () => (cut ? `terrain-${cut}` : 'terrain')
      return material
    }
    const material = [make(null), make('coast'), make('room')]
    return { material, streetPlan }
  }, [])

  // City.jsx fills cityTop / cityFoot while it renders, so read them afterwards.
  useLayoutEffect(() => {
    // the favelas with streets lay their own finer ground (favelaGround.js): leave out the faces under it
    const fw = favelaWorld()
    if (fw && !geometry.userData.favelaCut) {
      geometry.userData.favelaCut = true
      const index = geometry.index.array, pos = geometry.attributes.position
      const cell = MAP_SIZE / SEG
      const keep = (k) => {
        const x = (pos.getX(index[k]) + pos.getX(index[k + 1]) + pos.getX(index[k + 2])) / 3
        const z = (pos.getZ(index[k]) + pos.getZ(index[k + 1]) + pos.getZ(index[k + 2])) / 3
        return !fw.ground.cut.has(Math.floor((z + MAP_SIZE / 2) / cell) * SEG + Math.floor((x + MAP_SIZE / 2) / cell))
      }
      const groups = geometry.groups.map((gr) => {
        const tris = []
        for (let k = gr.start; k < gr.start + gr.count; k += 3) if (keep(k)) tris.push(index[k], index[k + 1], index[k + 2])
        return tris
      })
      geometry.setIndex(groups.flat())
      geometry.clearGroups()
      let start = 0
      groups.forEach((tris, m) => { geometry.addGroup(start, tris.length, m); start += tris.length })
    }
    // a shop's room you can walk into: the plain triangles under its floor move to the end of the plain group, into
    // a third group whose material cuts the ground away inside the room (the rest keep their early depth test)
    if (!geometry.userData.baseIndex) {
      geometry.userData.baseIndex = geometry.index.array.slice()
      geometry.userData.plain = geometry.groups[0].count
    }
    HOLE.cutTerrain = (box) => {
      const base = geometry.userData.baseIndex, P = geometry.userData.plain
      const index = geometry.index.array
      index.set(base)
      let end = P
      if (box) {
        HOLE.floor.value.set(box.x, box.z, box.hx, box.hz)
        HOLE.floorTurn.value.set(box.c, box.s, 0, 0)
        const r = Math.hypot(box.hx, box.hz)
        const pos = geometry.attributes.position.array
        for (let k = 0; k < end; k += 3) {
          let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
          for (let j = 0; j < 3; j++) {
            const v = index[k + j] * 3
            x0 = Math.min(x0, pos[v]); x1 = Math.max(x1, pos[v]); z0 = Math.min(z0, pos[v + 2]); z1 = Math.max(z1, pos[v + 2])
          }
          if (x1 < box.x - r || x0 > box.x + r || z1 < box.z - r || z0 > box.z + r) continue
          // swap this one to the end of the plain group, and look at what came in its place
          end -= 3
          for (let j = 0; j < 3; j++) { const t = index[k + j]; index[k + j] = index[end + j]; index[end + j] = t }
          k -= 3
        }
      } else HOLE.floor.value.set(0, 0, 0, 0)
      const [, coast] = geometry.groups
      geometry.clearGroups()
      geometry.addGroup(0, end, 0)
      geometry.addGroup(P, coast.count, 1)
      geometry.addGroup(end, P - end, 2)
      geometry.index.needsUpdate = true
    }
    const { data, width: W } = streetPlan.image
    for (let i = 0; i < cityCols * cityRows; i++) {
      const c = i % cityCols, r = Math.floor(i / cityCols)
      const x = CITY_GRID.x0 + (c + 0.5) * CITY_GRID.cell
      const z = CITY_GRID.z0 + (r + 0.5) * CITY_GRID.cell
      const offset = ((BLOCK_ROW + r) * W + c) * 4
      data[offset] = cityTop[i] ? 255 : 0
      data[offset + 1] = Math.min(255, (cityFoot[i] / MAX_FOOT) * 255)
      data[offset + 2] = cityPlaza[i] === CELL.square ? 200 + 20 * parkType(i) : cityPlaza[i] === CELL.forecourt ? 128 : 0
      data[offset + 3] = pavingAt(x, z) * 64
    }

    const streets = planStreets(cityTop, cityPlaza)
    for (let r = 0; r < JUNCTION_ROWS; r++) {
      const start = r * streets.width * 4
      const arms = streets.arms.subarray(start, start + streets.width * 4)
      data.set(arms.map((v) => v * 127), r * W * 4)
    }
    const put = (k, row, s) => {
      const a = ((JUNCTION_ROWS + row) * W + k) * 4, b = a + 2 * W * 4
      data[a] = s.major ? 255 : 0
      data[a + 1] = s.oneWay ? 255 : 0
      data[a + 2] = s.dir > 0 ? 255 : 0
      data[b] = Math.round(s.half * 20)
      data[b + 1] = (s.park + 1) * 100
      data[b + 2] = s.lanes * 50
    }
    streets.ns.forEach((s, c) => put(c, 0, s))
    streets.ew.forEach((s, r) => put(r, 1, s))
    streetPlan.needsUpdate = true
  }, [streetPlan, geometry])

  // drawn after the buildings, so the depth test skips the ground hidden behind them
  return <mesh geometry={geometry} material={material} receiveShadow renderOrder={1} />
}
