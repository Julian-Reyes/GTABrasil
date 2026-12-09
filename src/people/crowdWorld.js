// The one Crowd (made by People.jsx), shared with what else needs the walkers: the police (src/police/) put
// their officers among them.
let crowd = null

export function setCrowd(c) {
  crowd = c
}

export function currentCrowd() {
  return crowd
}
