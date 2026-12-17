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

// Liste des demandes
router.get('/', verifierToken, controller.getAllDemandes);

// Détail d'une demande
router.get('/:id', verifierToken, controller.getDemandeById);

router.get('/stats/supprimees', authentifier, autoriserRoles('administrateur', 'conseiller'), controller.getStatsSupprimees);

// ⚠️ IMPORTANT : Ces routes spécifiques DOIVENT être déclarées AVANT /:id
// pour ne pas être interprétées comme un ID.
router.put('/:id/statut', verifierToken, controller.changerStatut);
router.post('/:id/notes', verifierToken, controller.ajouterNote);
router.post('/:id/appels', verifierToken, controller.enregistrerAppel);



module.exports = router;
