require('dotenv').config();

const app = require('./src/app');
const { db } = require('./db/database');

const port = Number(process.env.PORT) || 5000;

let server;
Promise.resolve(db.ready).then(() => {
  server = app.listen(port, () => console.log(`Portal API listening on port ${port}.`));
}).catch((error) => {
  console.error(`Could not initialize MySQL: ${error.message}`);
  process.exitCode = 1;
});

function closeServer() {
  const closeDatabase = () => Promise.resolve(db.close()).finally(() => process.exit(0));
  if (server) server.close(closeDatabase);
  else closeDatabase();
}

process.on('SIGINT', closeServer);
process.on('SIGTERM', closeServer);