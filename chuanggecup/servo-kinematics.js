(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ServoKinematics = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const rad = degrees => degrees * Math.PI / 180;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const kinds = ['crank', 'yoke', 'cam', 'rack'];
  function angleAt(phase, amplitude) {
    return 90 - amplitude * Math.cos(phase * Math.PI * 2);
  }
  function position(kind, angle, radius, rod = 48) {
    const theta = rad(angle);
    if (kind === 'crank') return radius * Math.cos(theta) + Math.sqrt(rod * rod - (radius * Math.sin(theta)) ** 2);
    if (kind === 'rack') return radius * theta;
    return radius * Math.cos(theta);
  }
  function bounds(kind, amplitude, radius, rod = 48) {
    const a = position(kind, 90 - amplitude, radius, rod);
    const b = position(kind, 90 + amplitude, radius, rod);
    return { min: Math.min(a, b), max: Math.max(a, b), stroke: Math.abs(a - b) };
  }
  function sample(kind, phase, params) {
    const angle = angleAt(phase, params.amplitude);
    const limits = bounds(kind, params.amplitude, params.radius, params.rod || 48);
    const value = position(kind, angle, params.radius, params.rod || 48);
    return { angle, value, ...limits, down: value - limits.min, lift: limits.max - value };
  }
  return { rad, clamp, kinds, angleAt, position, bounds, sample };
});
