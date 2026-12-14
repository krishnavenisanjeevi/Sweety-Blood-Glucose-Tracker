require('dotenv').config({ quiet: true });

const env = process.env.NODE_ENV || 'development';

const databaseUrl =
  env === 'test' ? process.env.TEST_DATABASE_URL || process.env.DATABASE_URL : process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set. Copy server/.env.example to server/.env.');
}

const jwtSecret = process.env.JWT_SECRET || 'dev-only-secret';
if (env === 'production' && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in production.');
}

module.exports = {
  env,
  port: Number(process.env.PORT) || 4000,
  databaseUrl,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
};
