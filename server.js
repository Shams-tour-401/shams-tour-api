
const express = require('express');
const cors = require('cors');
require('dotenv').config();

const { testConnection } = require('./config/db');

const app = express();
const PORT = process.env.PORT || 3000;

// ========================================
// MIDDLEWARES
// ========================================

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static('uploads'));

// ========================================
// IMPORTATION DES ROUTES
// ========================================

const activitesRoutes = require('./modules/activites/routes');
const destinationsRoutes = require('./modules/destinations/routes');
const circuitsRoutes = require('./modules/circuits/routes');
const tarifsRoutes = require('./modules/tarifs/routes');
const lieuxRoutes = require('./modules/lieux/routes');
const trajetsRoutes = require('./modules/trajets/routes');
const authRoutes = require('./modules/auth/routes');
const demandesRoutes = require('./modules/demandes/routes');
const prestatairesRoutes = require('./modules/prestataires/routes');
const propositionsRoutes = require('./modules/propositions/routes');
const alertesRoutes = require('./modules/alertes/routes');
const utilisateursRoutes = require('./modules/utilisateurs/routes');
const photosRoutes = require('./modules/photos/routes');
const aiRoutes = require('./modules/ai/routes');

// ========================================
// ROUTES PRINCIPALES
// ========================================

app.get('/', (req, res) => {
  res.json({
    message: 'API Shams Tour',
    version: '1.0.0',
    status: 'OK',
    endpoints: {
      destinations: '/api/destinations',
      activites: '/api/activites',
      circuits: '/api/circuits',
      tarifs: '/api/tarifs',
      lieux: '/api/lieux',
      trajets: '/api/trajets',
      utilisateurs: '/api/utilisateurs',
      demandes: '/api/demandes',
      ai: '/api/ai'
    }
  });
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString()
  });
});

// ========================================
// BRANCHEMENT DES ROUTES
// ========================================

app.use('/api/activites', activitesRoutes);
app.use('/api/destinations', destinationsRoutes);
app.use('/api/circuits', circuitsRoutes);
app.use('/api/tarifs', tarifsRoutes);
app.use('/api/lieux', lieuxRoutes);
app.use('/api/trajets', trajetsRoutes);
app.use('/api/auth', authRoutes);

app.use('/api/demandes', demandesRoutes);
app.use('/api/demandes', propositionsRoutes);

app.use('/api/prestataires', prestatairesRoutes);
app.use('/api/alertes', alertesRoutes);
app.use('/api/utilisateurs', utilisateursRoutes);
app.use('/api/photos', photosRoutes);
app.use('/api/ai', aiRoutes);

// ========================================
// DÉMARRAGE DU SERVEUR
// ========================================

async function startServer() {
  try {
    const dbConnected = await testConnection();

    if (!dbConnected) {
      console.error(
        'Démarrage annulé : impossible de se connecter à PostgreSQL'
      );
      process.exit(1);
    }

    app.listen(PORT, () => {
      console.log(`Serveur démarré sur le port ${PORT}`);
      console.log(`Environnement : ${process.env.NODE_ENV || 'development'}`);
    });

  } catch (error) {
    console.error('Erreur de démarrage :', error);
    process.exit(1);
  }
}

startServer();
