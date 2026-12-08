// Traffic lights and street signs, planned from the street plan (streets.js)
// as plain data; streetSignMeshes.js draws them, streamed with the other
// sidewalk props.
//
// At every junction of three or four streets, one post per approach on the
// corner to the driver's right, just behind the stop line:
//  - at junctions on a main street or avenue, a traffic light: a tall pole
//    with an arm over the lanes holding the signal, a second signal lower on
//    the pole; north–south and east–west take turns (`group`), each junction
//    a little out of step with the next (`offset`)
//  - Rio's blue street-name plaques for both streets, and under each a plate
//    saying which way the street runs: an arrow along a one-way street, a
//    double arrow on a two-way one
//  - facing the driver, a round regulatory sign with the moves allowed
//    (straight on, left, right, or two of them), wherever one is not:
//    so a one-way cross street shows before you reach it
// and at the mouth of every one-way street, facing the junction, a red no
// entry sign for anyone about to turn into it the wrong way.
//
// Items are { x, y, z, sx, sy, sz, ry, c } like the other props, plus their
// shader data: `aTile` (which sign or plaque) and `aSignal` ([group, offset]).
import { heightAt, CITY, rowKey, ROW_SHIFT } from './terrain.js'

/** Sign faces on the sign atlas. */
export const SIGN = { straight: 0, left: 1, right: 2, straightLeft: 3, straightRight: 4, leftRight: 5, noEntry: 6, oneWay: 7, twoWay: 8 }

/** The signal cycle, seconds: each group has green, then amber, then red while the other goes. */
export const SIGNAL = { period: 40, green: 17, amber: 3 }

/**
 * What a signal shows at clock time t: 'green', 'amber' or 'red'. Group 0 is
 * the north–south approaches (and the seafront avenue), group 1 east–west (and
 * the cross streets coming down to the avenue); the same sums as the lamps'
 * shader in streetSignMeshes.js.
 */
export function signalState(group, offset, t) {
  const P = SIGNAL.period
  let cyc = ((t + offset * P) % P + P) % P
  if (group > 0.5) cyc = (cyc + P / 2) % P
  return cyc < SIGNAL.green ? 'green' : cyc < SIGNAL.green + SIGNAL.amber ? 'amber' : 'red'
}

// ---- street names ----------------------------------------------------------------
// Invented, the kind Rio's streets have: trees and flowers, the sea, birds,
// music. One per grid line; main streets and avenues are Avenidas.
const WORDS = [
  'das Acácias', 'dos Coqueiros', 'das Gaivotas', 'do Farol', 'da Pedra Alta', 'das Ondas', 'do Mirante', 'dos Pescadores',
  'das Conchas', 'do Sol Nascente', 'das Palmeiras', 'dos Ipês', 'das Bromélias', 'do Cais', 'das Hortênsias', 'do Coral',
  'das Andorinhas', 'dos Sabiás', 'do Bonde', 'da Restinga', 'das Orquídeas', 'dos Navegantes', 'da Maré', 'do Quebra-Mar',
  'das Jangadas', 'do Vento Sul', 'das Amendoeiras', 'dos Flamboyants', 'da Brisa', 'das Estrelas', 'do Horizonte', 'dos Golfinhos',
  'das Garças', 'do Recife', 'da Enseada', 'dos Cajueiros', 'das Mangueiras', 'do Canal', 'da Baía', 'dos Corais',
  'do Poente', 'da Aurora', 'do Luar', 'das Pitangueiras', 'dos Bem-te-vis', 'das Rendeiras', 'do Chorinho', 'da Seresta',
  'dos Poetas', 'das Letras', 'do Mosaico', 'dos Jasmins', 'das Violetas', 'do Jequitibá', 'das Paineiras', 'dos Jacarandás',
  'da Ventania', 'do Sereno', 'das Marés', 'dos Pelicanos', 'do Atalaia', 'da Gávea Nova', 'dos Ventos', 'das Areias',
  'do Morro Azul', 'da Cascata', 'das Lagoas', 'do Arvoredo', 'dos Lírios', 'das Magnólias', 'do Cajá', 'da Goiabeira',
  'dos Tucanos', 'das Araras', 'do Beija-Flor', 'das Corujas', 'dos Colibris', 'da Juriti', 'do Canário', 'das Saíras',
  'da Harmonia', 'do Samba Novo', 'das Modinhas', 'dos Violões', 'da Ciranda', 'do Batuque', 'das Cantigas', 'dos Pandeiros',
  'da Esperança', 'do Recreio', 'das Fontes', 'dos Arcos', 'da Ladeira Verde', 'do Largo Novo', 'das Pérolas', 'dos Cristais',
  'do Veleiro', 'das Velas', 'dos Remos', 'da Âncora', 'do Timoneiro', 'das Bússolas', 'dos Faróis', 'da Gaivota Branca',
  'do Coqueiral', 'das Tamareiras', 'dos Pinheirinhos', 'da Figueira', 'do Oiti', 'das Quaresmeiras', 'dos Manacás', 'da Sapucaia',
  'do Pau-Brasil', 'das Embaúbas', 'dos Guapuruvus', 'da Aroeira', 'do Angico', 'das Sibipirunas', 'dos Cedros', 'da Imbaúba',
]
// and for the streets the grid grew into, north-east over Botafogo, Flamengo and the centre (invented, like the rest)
const MORE_WORDS = [
  'dos Ourives', 'dos Alfaiates', 'do Mercado', 'da Alfândega', 'dos Tropeiros', 'do Rosário Velho', 'das Marrecas', 'do Aqueduto',
  'dos Barbeiros', 'da Quitanda Nova', 'do Senado Velho', 'dos Arcos Altos', 'das Laranjeiras Bravas', 'do Chafariz', 'da Prainha Velha', 'dos Ferreiros',
  'do Lampião', 'das Carruagens', 'dos Escrivães', 'do Trapiche', 'da Ladeira Torta', 'dos Sapateiros', 'do Paço Velho', 'das Lavadeiras',
  'do Relógio', 'dos Livreiros', 'da Boa Viagem', 'do Engenho Velho', 'das Mangueiras', 'dos Cocheiros', 'do Armazém', 'da Capela',
  'dos Tipógrafos', 'do Bonde Velho', 'das Quitandeiras', 'do Cais Velho', 'dos Ambulantes', 'da Fundição', 'do Sereno', 'das Violas',
  'dos Tamborins', 'do Jongo', 'da Chácara', 'dos Mascates', 'do Moinho', 'das Carroças', 'dos Estivadores', 'do Farolete',
  'da Gamboa Velha', 'dos Carpinteiros', 'do Vapor', 'das Gaiolas', 'dos Boticários', 'do Telégrafo', 'da Guarita', 'dos Calafates',
  'do Varadouro', 'das Bordadeiras', 'dos Ourinhos', 'do Ateliê', 'da Serenata', 'dos Seresteiros', 'do Lundu', 'das Pastoras',
  'dos Músicos', 'do Cavaquinho', 'da Cuíca', 'dos Cronistas', 'do Realejo', 'das Modinhas', 'dos Chorões',
]

/** Every street's name: { ns: [one per north–south line], ew: [one per east–west line] }, all different. */
const LEGACY_NS_LINES = 79 // north–south lines in the grid before it grew
// The historic core's streets keep their real names, on the nearest grid line of the right width: x 2912 runs from
// Praça XV to Candelária as Primeiro de Março does, Ouvidor passes the Colombo's block and Gonçalves Dias its front,
// Luís de Camões the Real Gabinete's, and the avenue Presidente Vargas comes in from the west to Candelária's island.
const REAL_NAMES = {
  ns: { 2912: 'R. Primeiro de Março', 2702: 'R. Gonçalves Dias', 2744: 'Av. Rio Branco', 2660: 'R. Senador Dantas', 2576: 'R. do Lavradio', 2450: 'R. Joaquim Silva' },
  ew: { [-2148]: 'R. do Ouvidor', [-2232]: 'R. Luís de Camões', [-2190]: 'Av. Presidente Vargas', [-1812]: 'Av. Mem de Sá', [-1938]: 'Av. Rep. do Paraguai', [-1854]: 'R. Evaristo da Veiga' },
}
const realName = (axis, at) => REAL_NAMES[axis][Math.round(at)]

export function streetNames(streets) {
  // dealt from the list in a shuffled order (7 is prime to its length, so none repeats)
  // (the lines the grid had before it grew keep theirs; the new ones are dealt the second list in order)
  const name = (i, major) => `${major ? 'Av.' : 'R.'} ${WORDS[(i * 7 + 3) % WORDS.length]}`
  const more = (k, major) => `${major ? 'Av.' : 'R.'} ${MORE_WORDS[k % MORE_WORDS.length]}`
  return {
    ns: streets.ns.map((s, c) => realName('ns', CITY.x0 + c * CITY.cell) || (c < LEGACY_NS_LINES ? name(c, s.major) : more(c - LEGACY_NS_LINES, s.major))),
    ew: streets.ew.map((s, r) => realName('ew', CITY.z0 + r * CITY.cell) || (r >= ROW_SHIFT ? name(LEGACY_NS_LINES + rowKey(r), s.major) : more(streets.ns.length - LEGACY_NS_LINES + r, s.major))),
  }
}

/** Index of a street's plaque on the plaque atlas: north–south lines first, then east–west. */
export const plaqueIndex = (axis, index, streets) => (axis === 'ns' ? index : streets.ns.length + index)

/** Where junction (c, r) is in the signal cycle, 0..1 of SIGNAL.period (the traffic reads it too). */
export const junctionOffset = (c, r) => hash(c, rowKey(r)) // (keyed by the junction's row in the old grid)
const hash = (a, b) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return s - Math.floor(s)
}

// arm k of a junction: N, E, S, W; its direction out of the junction
const ARM = [[0, -1], [1, 0], [0, 1], [-1, 0]]
const armOf = (dx, dz) => (dz < -0.5 ? 0 : dx > 0.5 ? 1 : dz > 0.5 ? 2 : 3)

/** Which round sign shows these allowed moves; null when all three are allowed or none is. */
export function movementSign(straight, left, right) {
  if (straight && left && right) return null
  if (straight && left) return SIGN.straightLeft
  if (straight && right) return SIGN.straightRight
  if (left && right) return SIGN.leftRight
  if (straight) return SIGN.straight
  if (left) return SIGN.left
  if (right) return SIGN.right
  return null
}

const POLE = 0x6b7075 // galvanised grey
const SIGN_POLE = 3.15, LIGHT_POLE = 5.7, ARM_Y = 5.45

/**
 * One traffic-light post into `out` ({ lightPoles, arms, heads, solids }):
 * a pole at (x, y, z), its signals facing `face` (a yaw: toward the oncoming
 * drivers); with `reach` > 0 an arm reaching that far along (rdx, rdz) over
 * the lanes with a head hanging from it, and always a head on the pole; or,
 * given a lower `height` and no reach, a short post with just the one head
 * (on a median, say). `group` and `offset` place it in the cycle.
 */
export function signalPost(out, x, y, z, face, reach, rdx, rdz, group, offset, height = LIGHT_POLE) {
  out.lightPoles.push({ x, y, z, sx: 1, sy: height, sz: 1, ry: 0, c: POLE })
  out.solids.push({ x, z, sx: 0.24, sz: 0.24, ry: 0, top: y + height })
  const fx = Math.sin(face), fz = Math.cos(face)
  const aSignal = [group, offset]
  if (reach > 0) {
    out.arms.push({ x, y: y + ARM_Y, z, sx: 1, sy: 1, sz: reach, ry: Math.atan2(rdx, rdz), c: POLE })
    out.heads.push({ x: x + rdx * reach, y: y + ARM_Y - 0.62, z: z + rdz * reach, sx: 1, sy: 1, sz: 1, ry: face, c: 0xffffff, aSignal })
  }
  const hy = reach > 0 ? 4.05 : height - 0.55
  out.heads.push({ x: x + rdx * 0.12 + fx * 0.1, y: y + hy, z: z + rdz * 0.12 + fz * 0.1, sx: 0.8, sy: 0.8, sz: 0.8, ry: face, c: 0xffffff, aSignal })
}

/**
 * Plan every junction's signs and lights. `taken` (optional) is the props'
 * occupancy record, so later props keep clear of the posts.
 */
/** `extra`: arms (`c,r,k`) where a road that isn't on the grid (an edge road, two-way) leaves the junction. */
export function planStreetSigns(streets, taken = null, extra = null) {
  const out = { signPoles: [], lightPoles: [], arms: [], heads: [], signs: [], plates: [], plaques: [], solids: [] }
  const { arms, ns, ew, width: W, height: H } = streets
  const post = (x, z, height) => {
    const y = heightAt(x, z)
    out.signPoles.push({ x, y, z, sx: 1, sy: height, sz: 1, ry: 0, c: POLE })
    out.solids.push({ x, z, sx: 0.14, sz: 0.14, ry: 0, top: y + height })
    if (taken) taken.add(x, z, 0.5)
    return y
  }
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const base = (r * W + c) * 4
      const has = [0, 1, 2, 3].map((k) => arms[base + k] > 0)
      const off = [0, 1, 2, 3].map((k) => !has[k] && !!extra?.has(`${c},${r},${k}`)) // an edge road out along arm k
      if (has.filter(Boolean).length + off.filter(Boolean).length < 3) continue
      const jx = CITY.x0 + c * CITY.cell, jz = CITY.z0 + r * CITY.cell
      const N = ns[c], E = ew[r]
      const streetOf = (k) => (k % 2 === 0 ? N : E)
      // can traffic leave the junction along arm k?
      const canExit = (k) => {
        if (off[k]) return true
        if (!has[k]) return false
        const s = streetOf(k)
        return !s.oneWay || s.dir === (k % 2 === 0 ? ARM[k][1] : ARM[k][0])
      }
      const signalled = N.major || E.major
      const offset = junctionOffset(c, r)

      // one post per approach: the approach comes in along arm k, heading back toward the junction
      for (let k = 0; k < 4; k++) {
        if (!has[k]) continue
        const hx = -ARM[k][0], hz = -ARM[k][1] // heading
        const rx = -hz, rz = hx // the driver's right
        const street = streetOf(k), cross = streetOf(k + 1)
        const comes = !street.oneWay || street.dir === (k % 2 === 0 ? hz : hx) // traffic can arrive this way
        const along = cross.half + 4.9, lat = street.half + 0.45
        const x = jx - hx * along + rx * lat, z = jz - hz * along + rz * lat
        const light = signalled && comes
        const face = Math.atan2(-hx, -hz) // toward the oncoming driver
        let y
        if (light) {
          // the arm reaches out over the lanes, the signal hanging at its end, another on the pole
          y = heightAt(x, z)
          if (taken) taken.add(x, z, 0.5)
          const reach = street.oneWay ? street.half + 0.45 : street.half / 2 + 0.9
          signalPost(out, x, y, z, face, reach, -rx, -rz, k % 2 === 0 ? 0 : 1, offset)
        } else y = post(x, z, SIGN_POLE)
        // the street names, crosswise at the top, and under each which way it runs; each
        // hangs off the pole like a flag along its own street, out over the corner
        const pr = light ? 0.1 : 0.045
        const plaques = [['ns', c, N, Math.PI / 2, 3.0, 2.56, 0, Math.sign(jz - z)], ['ew', r, E, 0, 2.8, 2.36, Math.sign(jx - x), 0]]
        for (const [axis, index, s, ry, py, ay, ox, oz] of plaques) {
          const px = x + ox * (0.32 + pr), pz = z + oz * (0.32 + pr), qx = x + ox * (0.25 + pr), qz = z + oz * (0.25 + pr)
          out.plaques.push({ x: px, y: y + py, z: pz, sx: 1, sy: 1, sz: 1, ry, c: 0xffffff, aTile: plaqueIndex(axis, index, streets) })
          // a one-way plate's arrow points along +x in its own frame: turn it to the street's direction
          const dirAngle = axis === 'ew' ? (s.dir > 0 ? 0 : Math.PI) : s.dir > 0 ? -Math.PI / 2 : Math.PI / 2
          out.plates.push({ x: qx, y: y + ay, z: qz, sx: 1, sy: 1, sz: 1, ry: s.oneWay ? dirAngle : ry, c: 0xffffff, aTile: s.oneWay ? SIGN.oneWay : SIGN.twoWay })
        }
        // the moves allowed from here, where they aren't all, in front of the pole
        if (comes) {
          const left = armOf(-rx, -rz), right = armOf(rx, rz), ahead = armOf(hx, hz)
          const tile = movementSign(canExit(ahead), canExit(left), canExit(right))
          const f = pr + 0.05
          if (tile !== null) out.signs.push({ x: x - hx * f, y: y + 1.95, z: z - hz * f, sx: 1, sy: 1, sz: 1, ry: face, c: 0xffffff, aTile: tile })
        }
      }
      // no entry into a one-way street against its flow
      for (let k = 0; k < 4; k++) {
        if (!has[k] || canExit(k)) continue
        const [dx, dz] = ARM[k]
        const rx = -dz, rz = dx // right of someone heading into the arm
        const street = streetOf(k), cross = streetOf(k + 1)
        const x = jx + dx * (cross.half + 3.2) + rx * (street.half + 0.45), z = jz + dz * (cross.half + 3.2) + rz * (street.half + 0.45)
        const y = post(x, z, 2.6)
        out.signs.push({ x: x - dx * 0.09, y: y + 2.2, z: z - dz * 0.09, sx: 1, sy: 1, sz: 1, ry: Math.atan2(-dx, -dz), c: 0xffffff, aTile: SIGN.noEntry })
      }
    }
  }
  return out
}
