const app = require('./app');
const config = require('./config');
const migrate = require('./db/migrate');

migrate()
  .then(() => {
    app.listen(config.port, () => console.log(`Sweety API listening on http://localhost:${config.port}`));
  })
  .catch((err) => {
    console.error('Could not prepare the database:', err.message);
    process.exit(1);
  });
