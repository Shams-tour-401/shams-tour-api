// modules/demandes/routes.js
const express = require('express');
const router = express.Router();
const controller = require('./controller');
const { verifierToken } = require('../../middlewares/auth');

// ========================================
// ROUTES PUBLIQUES (voyageur)
// ========================================

// Suivi par référence / jeton
router.get('/suivi/ref/:reference', controller.getDemandeByReference);
router.get('/suivi/:jeton', controller.getDemandeByJeton);

// ========================================
// ROUTES PROTÉGÉES (voyageur connecté)
// ========================================

// Créer une demande
router.post('/', verifierToken, controller.creerDemande);

// Mes demandes
router.get('/mes-demandes', verifierToken, controller.getMesDemandes);

// Modifier une demande (seulement si non confirmée/annulée)
router.put('/:id', verifierToken, controller.modifierDemande);

// Supprimer une demande (seulement si non confirmée/annulée)
router.delete('/:id', verifierToken, controller.supprimerDemande);

// ========================================
// ROUTES ADMIN (gestion des demandes)
// ========================================

// ⚠️ Routes spécifiques AVANT /:id pour éviter les conflits
router.get('/stats/supprimees', verifierToken, controller.getStatsSupprimees);

// Liste des demandes
router.get('/', verifierToken, controller.getAllDemandes);

// Détail d'une demande (DOIT être après toutes les routes spécifiques)
router.get('/:id', verifierToken, controller.getDemandeById);

// Actions sur une demande
router.put('/:id/statut', verifierToken, controller.changerStatut);
router.post('/:id/notes', verifierToken, controller.ajouterNote);
router.post('/:id/appels', verifierToken, controller.enregistrerAppel);

module.exports = router;
