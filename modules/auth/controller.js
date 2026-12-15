// modules/auth/controller.js
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const { pool } = require('../../config/db');
const { envoyerEmail } = require('../../utils/email');
const { templateBienvenue, templateDemande, templateCodePin } = require('../../utils/emailTemplates');

// Configuration de l'envoi de mail
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});

// ✅ Fonction utilitaire de normalisation du sexe
function normaliserSexe(sexe) {
  if (!sexe) return null;
  const s = String(sexe).toLowerCase().trim();

  if (s === 'm' || s === 'homme' || s === 'h' || s === 'male' || s === 'man') {
    return 'M';
  }
  if (s === 'f' || s === 'femme' || s === 'female' || s === 'woman' || s === 'madame' || s === 'mme') {
    return 'F';
  }
  return 'autre';
}

// 1. CONNEXION
async function login(req, res) {
  try {
    const { identifiant, mot_de_passe } = req.body;
    if (!identifiant || !mot_de_passe) return res.status(400).json({ error: 'Champs requis' });

    const result = await pool.query(
      "SELECT * FROM utilisateur WHERE (email = $1 OR identifiant = $2) AND statut = 'actif'",
      [identifiant, identifiant]
    );

    if (result.rows.length === 0) return res.status(401).json({ error: 'Identifiants incorrects' });

    const utilisateur = result.rows[0];
    const valide = await bcrypt.compare(mot_de_passe, utilisateur.mot_de_passe_hash);
    if (!valide) return res.status(401).json({ error: 'Identifiants incorrects' });

    await pool.query('UPDATE utilisateur SET derniere_connexion = NOW() WHERE id = $1', [utilisateur.id]);

    const token = jwt.sign(
      { id: utilisateur.id, role: utilisateur.role, nom_complet: utilisateur.nom_complet },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({
      message: 'Connexion réussie',
      token,
      utilisateur: {
        id: utilisateur.id,
        nom: utilisateur.nom,
        prenom: utilisateur.prenom,
        email: utilisateur.email,
        sexe: normaliserSexe(utilisateur.sexe), // ✅ Normalisé
        role: utilisateur.role
      }
    });
  } catch (error) {
    console.error('❌ ERREUR LOGIN :', error);
    res.status(500).json({ error: 'Erreur serveur', details: error.message });
  }
}

// 2. INSCRIPTION
async function register(req, res) {
  try {
    const { nom, prenom, email, mot_de_passe, sexe } = req.body;

    // ✅ prénom facultatif : on ne le met PAS dans la vérification
    if (!nom || !email || !mot_de_passe || !sexe) {
      return res.status(400).json({ error: 'Nom, email, mot de passe et sexe sont obligatoires' });
    }

    // ✅ VALIDATION FORCE DU MOT DE PASSE
    const regex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
    if (!regex.test(mot_de_passe)) {
      return res.status(400).json({
        error: 'Le mot de passe doit contenir : 8 caractères minimum, 1 majuscule, 1 minuscule, 1 chiffre, 1 caractère spécial'
      });
    }

    // ✅ NORMALISER le sexe
    const sexeNormalise = normaliserSexe(sexe);
    console.log('📝 Inscription:', {
      nom,
      prenom: prenom || '(non renseigné)',
      email,
      sexe_brut: sexe,
      sexe_normalise: sexeNormalise,
    });

    const existant = await pool.query('SELECT id FROM utilisateur WHERE email = $1', [email]);
    if (existant.rows.length > 0) {
      return res.status(400).json({ error: 'Cet email est déjà utilisé' });
    }

    const hash = await bcrypt.hash(mot_de_passe, 10);
    const identifiant = email.split('@')[0] + Math.floor(Math.random() * 1000);

    // ✅ nomComplet sans espace au début si prenom est vide
    const prenomTrim = prenom ? String(prenom).trim() : '';
    const nomTrim = String(nom).trim();
    const nomComplet = prenomTrim ? `${prenomTrim} ${nomTrim}` : nomTrim;

    await pool.query(`
      INSERT INTO utilisateur (identifiant, prenom, nom, nom_complet, email, sexe, mot_de_passe_hash, role, statut)
      VALUES ($1, $2, $3, $4, $5, $6, $7, 'client', 'actif')
    `, [
      identifiant,
      prenomTrim || null,     // ✅ null si vide
      nomTrim,
      nomComplet,
      email.trim().toLowerCase(),
      sexeNormalise,
      hash
    ]);

       // ENVOYER L'EMAIL DE BIENVENUE
    try {
      const template = templateBienvenue({ nom: nomTrim, prenom: prenomTrim });
      await envoyerEmail({
        to: email.trim().toLowerCase(),
        subject: template.subject,
        html: template.html,
      });
    } catch (emailError) {
      console.error('⚠️ Email bienvenue non envoyé:', emailError.message);
      // On ne bloque pas l'inscription si l'email échoue
    }

    res.status(201).json({ message: 'Compte créé avec succès' });
  } catch (error) {
    console.error('❌ ERREUR REGISTER :', error);
    res.status(500).json({ error: 'Erreur serveur', details: error.message });
  }
}

// 3. MOT DE PASSE OUBLIÉ
async function forgotPassword(req, res) {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'Email requis' });
    }

    const users = await pool.query(
      'SELECT id, nom, prenom FROM utilisateur WHERE email = $1',
      [email.toLowerCase().trim()]
    );
    if (users.rows.length === 0) {
      return res.status(404).json({ error: 'Aucun compte associé à cet email' });
    }

    // ✅ Générer un code PIN à 6 chiffres
    const pin = Math.floor(100000 + Math.random() * 900000).toString();
    const expiration = new Date(Date.now() + 15 * 60000); // 15 minutes

    // ✅ Supprimer les anciens codes non utilisés pour cet email
    await pool.query(
      'DELETE FROM reinitialisation_pin WHERE email = $1 AND utilise = 0',
      [email]
    );

    // ✅ Insérer le nouveau code
    await pool.query(
      `INSERT INTO reinitialisation_pin (email, code_pin, expiration) VALUES ($1, $2, $3)`,
      [email, pin, expiration]
    );

    // ✅ Envoyer l'email avec le code (via Brevo)
    try {
      const user = users.rows[0];
      const template = templateCodePin({
        nom: user.nom,
        prenom: user.prenom,
        codePin: pin,
      });

      await envoyerEmail({
        to: email.toLowerCase().trim(),
        subject: template.subject,
        html: template.html,
      });
    } catch (emailError) {
      console.error('⚠️ Email code PIN non envoyé:', emailError.message);
      // On continue quand même (le code est en base)
    }

    res.json({ message: 'Code envoyé par email. Vérifiez votre boîte (et le dossier spam).' });
  } catch (error) {
    console.error('❌ ERREUR FORGOT PASSWORD :', error);
    res.status(500).json({ error: 'Erreur serveur', details: error.message });
  }
}

// 4. RÉINITIALISATION DU MOT DE PASSE
async function resetPassword(req, res) {
  try {
    const { email, code_pin, nouveau_mot_de_passe } = req.body;

    if (!email || !code_pin || !nouveau_mot_de_passe) {
      return res.status(400).json({ error: 'Email, code PIN et nouveau mot de passe requis' });
    }

    // ✅ VALIDATION FORCE DU MOT DE PASSE
    const regex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
    if (!regex.test(nouveau_mot_de_passe)) {
      return res.status(400).json({
        error: 'Le mot de passe doit contenir : 8 caractères minimum, 1 majuscule, 1 minuscule, 1 chiffre, 1 caractère spécial'
      });
    }

    // ✅ Vérifier le code PIN
    const pins = await pool.query(`
      SELECT * FROM reinitialisation_pin
      WHERE email = $1 AND code_pin = $2 AND expiration > NOW() AND utilise = 0
      ORDER BY id DESC LIMIT 1
    `, [email.toLowerCase().trim(), code_pin]);

    if (pins.rows.length === 0) {
      return res.status(400).json({ error: 'Code PIN invalide ou expiré' });
    }

    // ✅ Hasher et mettre à jour le mot de passe
    const hash = await bcrypt.hash(nouveau_mot_de_passe, 10);
    await pool.query(
      'UPDATE utilisateur SET mot_de_passe_hash = $1 WHERE email = $2',
      [hash, email.toLowerCase().trim()]
    );

    // ✅ Marquer le code comme utilisé
    await pool.query(
      'UPDATE reinitialisation_pin SET utilise = 1 WHERE id = $1',
      [pins.rows[0].id]
    );

    res.json({ message: 'Mot de passe réinitialisé avec succès' });
  } catch (error) {
    console.error('❌ ERREUR RESET PASSWORD :', error);
    res.status(500).json({ error: 'Erreur serveur', details: error.message });
  }
}
// GET /api/auth/me
async function getMe(req, res) {
  try {
    const result = await pool.query(
      'SELECT id, identifiant, nom_complet, role FROM utilisateur WHERE id = $1',
      [req.utilisateur.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Utilisateur non trouvé' });
    res.json(result.rows[0]);
  } catch (error) {
    console.error('❌ ERREUR GETME :', error);
    res.status(500).json({ error: 'Erreur serveur', details: error.message });
  }
}

// PUT /api/auth/profil
async function updateProfil(req, res) {
  try {
    const { nom, prenom, email, sexe } = req.body;
    const userId = req.utilisateur.id;

    const sexeNormalise = normaliserSexe(sexe);

    // ✅ nomComplet sans espace au début si prenom est vide
    const prenomTrim = prenom ? String(prenom).trim() : '';
    const nomTrim = String(nom || '').trim();
    const nomComplet = prenomTrim ? `${prenomTrim} ${nomTrim}` : nomTrim;

    await pool.query(`
      UPDATE utilisateur
      SET nom = $1, prenom = $2, nom_complet = $3, email = $4, sexe = $5
      WHERE id = $6
    `, [nomTrim, prenomTrim || null, nomComplet, email, sexeNormalise, userId]);

    res.json({ message: 'Profil mis à jour avec succès' });
  } catch (error) {
    console.error('❌ ERREUR UPDATE PROFIL :', error);
    if (error.code === '23505') {
      return res.status(400).json({ error: 'Cet email est déjà utilisé par un autre compte' });
    }
    res.status(500).json({ error: 'Erreur serveur', details: error.message });
  }
}

// PUT /api/auth/change-password
async function changePassword(req, res) {
  try {
    const { ancien_mot_de_passe, nouveau_mot_de_passe } = req.body;
    const userId = req.utilisateur.id;

    // ✅ VALIDATION FORCE DU MOT DE PASSE
    const regex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
    if (!regex.test(nouveau_mot_de_passe)) {
      return res.status(400).json({
        error: 'Le mot de passe doit contenir : 8 caractères minimum, 1 majuscule, 1 minuscule, 1 chiffre, 1 caractère spécial'
      });
    }

    const result = await pool.query('SELECT mot_de_passe_hash FROM utilisateur WHERE id = $1', [userId]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Utilisateur non trouvé' });

    const valide = await bcrypt.compare(ancien_mot_de_passe, result.rows[0].mot_de_passe_hash);
    if (!valide) {
      return res.status(400).json({ error: 'L\'ancien mot de passe est incorrect' });
    }

    const hash = await bcrypt.hash(nouveau_mot_de_passe, 10);
    await pool.query('UPDATE utilisateur SET mot_de_passe_hash = $1 WHERE id = $2', [hash, userId]);

    res.json({ message: 'Mot de passe modifié avec succès' });
  } catch (error) {
    console.error('❌ ERREUR CHANGE PASSWORD :', error);
    res.status(500).json({ error: 'Erreur serveur', details: error.message });
  }
}

module.exports = {
  login,
  register,
  forgotPassword,
  resetPassword,
  updateProfil,
  changePassword,
  getMe
};
