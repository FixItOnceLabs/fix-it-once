/** One of the engine's extra threads. It runs its share of every step that threads.ts starts. */
export interface HelperStart { mod: WebAssembly.Module; memory: WebAssembly.Memory; control: Int32Array; top: number; tls: number }

const run = ({ data }: MessageEvent<HelperStart>, port: MessagePort) => {
  const { control } = data
  const engine = new WebAssembly.Instance(data.mod, {
    env: { memory: data.memory, now: () => performance.now() / 1000, parallel_for: () => { throw new Error('A step started inside a step') } },
  }).exports as unknown as {
    __stack_pointer: WebAssembly.Global; __wasm_init_tls(at: number): void; tinyasr_web_task(task: number, context: number, i: number): void
  }
  engine.__stack_pointer.value = data.top
  engine.__wasm_init_tls(data.tls)
  port.postMessage('up')
  for (let seen = 0; ;) {
    for (let k = 0; Atomics.load(control, 0) === seen; k++) if (k > 2000) Atomics.wait(control, 0, seen)
    seen = Atomics.load(control, 0)
    const n = control[1]!, task = control[4]!, context = control[5]!
    for (let i; (i = Atomics.add(control, 2, 1)) < n;) engine.tinyasr_web_task(task, context, i)
    Atomics.add(control, 3, 1)
    Atomics.notify(control, 3)
  }
}

// The page starts this thread and hands it a line to the engine's worker, which sends the rest.
onmessage = ({ data: port }: MessageEvent<MessagePort>) => { port.onmessage = (e: MessageEvent<HelperStart>) => run(e, port) }
