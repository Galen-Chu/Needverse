// test-only: controllable gamepad and device-orientation permission (inject before page load, after shim.js)
(() => {
  // Gamepad: window.__pad.set({ axes:[lx,ly,rx,ry], pressed:[0,...] }) then the page's next poll sees it.
  const pad = { id: 'Needverse test pad (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: 0,
    axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
  let on = false;
  navigator.getGamepads = () => [on ? pad : null, null, null, null];
  window.__pad = {
    connect() { on = true; const e = new Event('gamepadconnected'); e.gamepad = pad; window.dispatchEvent(e); },
    disconnect() { on = false; const e = new Event('gamepaddisconnected'); e.gamepad = pad; window.dispatchEvent(e); },
    set({ axes, pressed = [] } = {}) {
      if (axes) pad.axes = axes.slice();
      pad.buttons.forEach((b, i) => { b.pressed = pressed.includes(i); b.value = b.pressed ? 1 : 0; });
      pad.timestamp++;
    },
  };
  // iOS-style permission prompt: window.__orientPermission = 'granted' | 'denied' (default granted).
  // Chrome 158 ships a NATIVE requestPermission (auto-grants once overridePermissions gave the sensors),
  // so the old "install only if missing" guard left PERM=denied uneffective — override unconditionally.
  if (window.DeviceOrientationEvent) {
    DeviceOrientationEvent.requestPermission = async () => window.__orientPermission || 'granted';
  }
})();
