// Input defaults and button mapping (SA 15.4, 15.5; kit spec/input/defaults.js v1.1).
// Values are starting points; tune on real devices but keep the keys.
export const CONTROLS_DEFAULT = { gyro: true, gamepad: true, defaultMode: 'window', virtualStick: false };

export const INPUT = {
  gyro: {
    smoothingMs: 80,          // low-pass time constant on the orientation quaternion
    deadZoneDeg: 4,           // steer mode: tilt below this does nothing
    maxTiltDeg: 30,           // steer mode: tilt at which turn rate is max
    turnRateDeg: 90,          // steer mode: max deg/s
    pitchLimitDeg: 85,        // both modes
    // window mode: yaw/pitch = (current orientation) relative to the orientation captured at dive / recenter.
    // Use quaternions from alpha/beta/gamma + screen.orientation.angle; never add Euler angles directly.
  },
  touch: {
    dragSensitivity: 1,       // same as the current touch drag (reference/ocean-current)
    holdToMove: true,         // one finger held = forward, second finger = fast
  },
  pad: {
    stickDeadZone: 0.15,      // radial
    lookSpeedDeg: 120,        // right stick, deg/s at full deflection
    invertY: false,
    triggerThreshold: 0.5,
  },
  mobile: {
    // detection for auto-selecting quality level 3 and the mobile HUD
    isMobile: () => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820,
    inAppBrowser: /Line\/|FBAN|FBAV|Instagram|MicroMessenger/i,
  },
};

// Standard Gamepad mapping (https://w3c.github.io/gamepad/#remapping) -> actions / axes
export const PAD_MAP = {
  axes: { moveX: 0, moveZ: 1, lookX: 2, lookY: 3 },   // moveZ: push up (negative) = forward
  buttons: {
    0: 'plant',            // A / Cross (south)
    4: 'down',             // LB  (held)
    5: 'up',               // RB  (held)
    7: 'fast',             // RT  (held, > triggerThreshold)
    10: 'fast',            // L3  (held)
    11: 'recenter',        // R3
    8: 'mute',             // Select / Back
    9: 'menu',             // Start
    14: 'viewpointPrev',   // D-pad left
    15: 'viewpointNext',   // D-pad right
  },
};

// Keyboard stays exactly as the current ocean build (W A S D Q E Shift 1-6 G Esc M).
