// A random id. crypto.randomUUID only exists on https and localhost, so a phone opening the dev
// server by its network address (http://192.168…) would fail; getRandomValues works everywhere.
export const randomId = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16)).join('-');
