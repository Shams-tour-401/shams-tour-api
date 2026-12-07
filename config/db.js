// config/db.js
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const pool = new Pool({
  // ⚠️ L'URL sur Render NE DOIT PAS contenir ?sslmode=require
  connectionString: process.env.DATABASE_URL, 
  ssl: {
    rejectUnauthorized: true,
    ca: fs.readFileSync(path.join(__dirname, '..', 'certs', 'ca.pem')).toString(),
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
