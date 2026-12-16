import { fromMidi } from "./midi";
self.onmessage = ({ data }) => {
  try {
    postMessage({ project: fromMidi(data.bytes, data.guitar) });
  } catch (err) {
    postMessage({ error: String(err) });
  }
};
