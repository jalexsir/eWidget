"use strict";
const { loadConfig } = require("./config");
const { createService } = require("./service");

async function main() {
  const service = createService({ config: loadConfig(), log: (text) => console.log(text) });
  await service.start();
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await service.stop();
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
