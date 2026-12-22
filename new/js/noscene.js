// A stand-in for the 3D view (ClosetScene in scene.js) where the browser can't start WebGL:
// switched off, a blocked graphics driver, some remote desktops. It answers everything app.js
// asks of the scene and draws nothing, so the price, the lists, the drawings and Send still work.
// test/noscene.test.js fails if app.js starts using a scene member that is missing here.
export const NO_SCENE = {
  motion: false,
  stepped: false,
  strayed: false,
  carrying: false,
  measures: [],
  pending: null,
  viewName: "overview",
  flat: false,
  update() {},
  unveil() {},
  setGhost() {},
  dropCarry() {},
  fit() {},
  setView() {},
  setFlat() {},
  setCut() {},
  setDims() {},
  setInsets() {},
  setLook() {},
  step: () => false,
  setMotion: async () => false,
  setMeasuring() {},
  cancelMeasure() {},
  clearMeasures() {},
  getPose: () => null,
  // pictures: none. The My designs list shows its empty frame and the PDF leaves the 3D pictures out.
  lifelike: false,
  cabinetPicture: () => null,
  snapshot: () => "",
  renderPose: () => "",
  renderView: () => "",
  renderDesign: () => "",
  thumbnail: () => "",
};
