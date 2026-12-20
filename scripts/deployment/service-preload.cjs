'use strict';

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  const deadline = Date.now() + 20000;
  const signalWhenReady = () => {
    if (process.listenerCount('SIGTERM') > 0) {
      process.emit('SIGTERM', 'SIGTERM');
    } else if (Date.now() < deadline) {
      setTimeout(signalWhenReady, 100);
    } else {
      process.exit(1);
    }
  };
  signalWhenReady();
}
process.on('message', (message) => {
  if (message === 'headend-shutdown') shutdown();
});
process.on('disconnect', shutdown);
