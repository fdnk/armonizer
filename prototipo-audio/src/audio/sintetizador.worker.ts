import { WorkerSynthesizerCore } from "spessasynth_lib";

type Args = ConstructorParameters<typeof WorkerSynthesizerCore>;
type Mensaje = Parameters<WorkerSynthesizerCore["handleMessage"]>[0];
let core: WorkerSynthesizerCore | undefined;

self.onmessage = (e: MessageEvent) => {
  const puerto = e.ports[0];
  if (puerto) {
    core = new WorkerSynthesizerCore(e.data as Args[0], puerto, self.postMessage.bind(self) as unknown as Args[2]);
  } else {
    core?.handleMessage(e.data as Mensaje);
  }
};
