// Shared touch input; keyboard input stays independent for hybrid devices.
// steer: -1 (left) .. 1 (right); throttle and brake are held buttons.
export const touchInput = { steer: 0, throttle: false, brake: false, lookBack: false }

export function resetTouchInput() {
  touchInput.steer = 0
  touchInput.throttle = false
  touchInput.brake = false
  touchInput.lookBack = false
}

// Steering stick: only sideways travel counts. Gentle near the centre, and
// full travel reaches full lock, which the bike needs for its tightest turns.
export function stickSteer(dx, radius) {
  const travel = Math.min(Math.abs(dx) / radius, 1)
  const strength = Math.max(0, (travel - 0.12) / 0.88) ** 1.3
  return {
    steer: Math.sign(dx) * strength,
    x: Math.sign(dx) * travel * radius,
  }
}
