// A pane's worker: physics/service.js with a thread of its own, so that the two
// mechanics run on two cores and the page stays smooth whatever they cost.

import { Service } from './physics/service.js';

const service = new Service((message, transfer) => postMessage(message, transfer));

// One picture, then back to the queue: a message that came meanwhile (another target,
// another state) is heard before the next picture is begun.
const again = new MessageChannel();
let waiting = false;
function pump() {
  if (waiting || !service.busy) return;
  waiting = true;
  again.port2.postMessage(0);
}
again.port1.onmessage = () => { waiting = false; service.tick(); pump(); };
onmessage = (e) => { service.handle(e.data); pump(); };
