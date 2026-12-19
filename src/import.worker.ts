import { importSessionMidi } from "./midi";
self.onmessage = ({ data }) => {
  try {
    postMessage({ project: importSessionMidi(data.bytes, data.guitar) });
  } catch (err) {
    postMessage({ error: String(err) });
  }
};
