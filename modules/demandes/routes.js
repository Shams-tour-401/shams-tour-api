
const express = require('express');
const router = express.Router();

const controller = require('./controller');
const { verifierToken } = require('../../middlewares/auth');

// ========================================
// ROUTES VOYAGEUR
// ========================================

// modules/demandes/routes.js
router.put('/:id', verifierToken, controller.modifierDemande);
router.delete('/:id', verifierToken, controller.supprimerDemande);

// Créer une demande
router.post('/', verifierToken, controller.creerDemande);

// Consulter une demande avec sa référence
router.get(
  '/suivi/ref/:reference',
  controller.getDemandeByReference
);

// Consulter une demande avec son jeton
router.get(
  '/suivi/:jeton',
  controller.getDemandeByJeton
);

// Consulter les demandes de l'utilisateur connecté
router.get(
  '/mes-demandes',
  verifierToken,
  controller.getMesDemandes
);

// ========================================
// ROUTES DE GESTION DES DEMANDES
// ========================================

// Liste des demandes
router.get(
  '/',
  verifierToken,
  controller.getAllDemandes
);

// Détail d'une demande
router.get(
  '/:id',
  verifierToken,
  controller.getDemandeById
);

// Modifier le statut
router.put(
  '/:id/statut',
  verifierToken,
  controller.changerStatut
);

// Ajouter une note
router.post(
  '/:id/notes',
  verifierToken,
  controller.ajouterNote
);

// Enregistrer un appel
router.post(
  '/:id/appels',
  verifierToken,
  controller.enregistrerAppel
);

module.exports = router;
