// config/db.js
const { Pool } = require('pg');
require('dotenv').config();

// On prépare la configuration
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Aiven exige SSL, on l'active avec rejectUnauthorized: false
  ssl: {
    rejectUnauthorized: false
  }
});

// Test de connexion
async function testConnection() {
  try {
    const client = await pool.connect();
    console.log('✅ Connexion PostgreSQL réussie (Aiven)');
    client.release();
    return true;
  } catch (error) {
    console.error('❌ Erreur de connexion PostgreSQL :', error.message);
    return false;
  }
}

module.exports = { pool, testConnection };
