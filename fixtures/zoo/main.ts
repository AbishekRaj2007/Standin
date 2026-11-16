import { parseDefects, startZoo } from './server.js';

const zoo = await startZoo({
  defects: parseDefects(process.env.ZOO_DEFECTS),
  port: Number(process.env.PORT ?? 4100),
  loginWall: process.env.ZOO_LOGIN_WALL === '1',
});
console.log(
  `zoo listening on ${zoo.url}  defects: ${zoo.defects.join(', ') || '(none, clean build)'}`,
);
const stop = () => void zoo.close().then(() => process.exit(0));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
