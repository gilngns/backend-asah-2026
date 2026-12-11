import { createApp } from "./app.js";
import { config } from "./config.js";
import { prisma } from "./shared/prisma.js";

const server = createApp().listen(config.port, () => {
  console.log(`API jalan di http://localhost:${config.port} (layanan AI: ${config.aiServiceUrl})`);
});

async function shutdown() {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
