export const colors = {
  /** Triangles for planes farther out. */
  signal: '#E6FF4A',
  /** Triangles for planes within NEARBY_NM. */
  nearby: '#FF9142',
  text: '#FFFFFF',
  textMuted: '#B4BEC8',
  panel: 'rgba(11, 16, 22, 0.78)',
  panelSolid: '#10161D',
  /** Buttons on top of `panelSolid`. */
  raised: 'rgba(255, 255, 255, 0.12)',
  line: 'rgba(255, 255, 255, 0.16)',
  /** Dark edge that keeps markers readable against bright sky. */
  halo: 'rgba(0, 0, 0, 0.6)',
  background: '#0B1016',
};

/** Planes closer than this are drawn in the `nearby` colour. */
export const NEARBY_NM = 3;

export const TOUCH_SIZE = 48;
