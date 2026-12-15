// utils/emailTemplates.js

/**
 * Template : Email de bienvenue (création de compte)
 */
function templateBienvenue({ nom, prenom }) {
  const nomComplet = prenom ? `${prenom} ${nom}` : nom;
  
  return {
    subject: 'Bienvenue chez Shams Tour ! 🎉',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px;">
        <div style="text-align: center; margin-bottom: 24px;">
          <h1 style="color: #C0392B; margin: 0;">Shams Tour</h1>
        </div>
        <h2 style="color: #2C3E50;">Bonjour ${nomComplet},</h2>
        <p style="color: #555; line-height: 1.6;">
          Votre compte a été créé avec succès ! 🎉
        </p>
        <p style="color: #555; line-height: 1.6;">
          Vous pouvez dès maintenant :
        </p>
        <ul style="color: #555; line-height: 1.8;">
          <li>Explorer nos circuits et activités à Madagascar</li>
          <li>Créer vos séjours personnalisés</li>
          <li>Suivre l'avancement de vos demandes</li>
        </ul>
        <div style="text-align: center; margin: 30px 0;">
          <a href="https://shams-tour.com" 
             style="background: #C0392B; color: white; padding: 12px 30px; 
                    text-decoration: none; border-radius: 25px; font-weight: bold;">
            Découvrir Shams Tour
          </a>
        </div>
        <p style="color: #999; font-size: 12px; text-align: center; margin-top: 30px;">
          Cet email a été envoyé automatiquement. Merci de ne pas y répondre.
        </p>
      </div>
    `,
  };
}

/**
 * Template : Email de confirmation de demande
 */
function templateDemande({ nom, prenom, reference, destination, dateDepart, prixEstime, jetonSuivi }) {
  const nomComplet = prenom ? `${prenom} ${nom}` : nom;
  const lienSuivi = `https://shams-tour.com/suivi/${jetonSuivi}`;
  
  return {
    subject: `Confirmation de votre demande ${reference} - Shams Tour`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px;">
        <div style="text-align: center; margin-bottom: 24px;">
          <h1 style="color: #C0392B; margin: 0;">Shams Tour</h1>
        </div>
        <h2 style="color: #2C3E50;">Bonjour ${nomComplet},</h2>
        <p style="color: #555; line-height: 1.6;">
          Nous avons bien reçu votre demande de séjour. ✅
        </p>
        <div style="background: #F8F9FA; border-radius: 12px; padding: 20px; margin: 20px 0;">
          <h3 style="color: #2C3E50; margin-top: 0;">Récapitulatif</h3>
          <table style="width: 100%; border-collapse: collapse;">
            <tr>
              <td style="padding: 8px 0; color: #666;">Référence</td>
              <td style="padding: 8px 0; font-weight: bold; color: #2C3E50;">${reference}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #666;">Destination</td>
              <td style="padding: 8px 0; font-weight: bold; color: #2C3E50;">${destination}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #666;">Date de départ</td>
              <td style="padding: 8px 0; font-weight: bold; color: #2C3E50;">${dateDepart}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #666;">Prix estimé</td>
              <td style="padding: 8px 0; font-weight: bold; color: #C0392B;">${Number(prixEstime).toLocaleString('fr-FR')} Ar</td>
            </tr>
          </table>
        </div>
        <p style="color: #555; line-height: 1.6;">
          ⚠️ <strong>Important :</strong> Votre demande n'est pas encore une réservation confirmée. 
          Un conseiller vous contactera pour vérifier les disponibilités et confirmer votre voyage.
        </p>
        <div style="text-align: center; margin: 30px 0;">
          <a href="${lienSuivi}" 
             style="background: #C0392B; color: white; padding: 12px 30px; 
                    text-decoration: none; border-radius: 25px; font-weight: bold;">
            Suivre ma demande
          </a>
        </div>
        <p style="color: #999; font-size: 12px; text-align: center; margin-top: 30px;">
          Cet email a été envoyé automatiquement. Merci de ne pas y répondre.
        </p>
      </div>
    `,
  };
}

/**
 * Template : Code PIN de réinitialisation de mot de passe
 */
function templateCodePin({ nom, prenom, codePin }) {
  const nomComplet = prenom ? `${prenom} ${nom}` : nom;
  
  return {
    subject: 'Code de réinitialisation - Shams Tour',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px;">
        <div style="text-align: center; margin-bottom: 24px;">
          <h1 style="color: #C0392B; margin: 0;">Shams Tour</h1>
        </div>
        <h2 style="color: #2C3E50;">Bonjour ${nomComplet},</h2>
        <p style="color: #555; line-height: 1.6;">
          Vous avez demandé à réinitialiser votre mot de passe. Voici votre code de vérification :
        </p>
        <div style="background: #F8F9FA; border-radius: 16px; padding: 30px; margin: 24px 0; text-align: center;">
          <p style="color: #666; margin: 0 0 12px; font-size: 14px;">Votre code de vérification</p>
          <div style="font-size: 48px; font-weight: 900; letter-spacing: 12px; color: #C0392B; font-family: 'Courier New', monospace;">
            ${codePin}
          </div>
          <p style="color: #999; margin: 12px 0 0; font-size: 12px;">Valable 15 minutes</p>
        </div>
        <p style="color: #555; line-height: 1.6;">
          Saisissez ce code dans l'application pour choisir un nouveau mot de passe.
        </p>
        <div style="background: #FFF3E0; border-left: 4px solid #E67E22; padding: 12px 16px; margin: 20px 0; border-radius: 8px;">
          <p style="color: #E67E22; margin: 0; font-size: 13px;">
            ⚠️ Si vous n'êtes pas à l'origine de cette demande, ignorez cet email. 
            Votre mot de passe restera inchangé.
          </p>
        </div>
        <p style="color: #999; font-size: 12px; text-align: center; margin-top: 30px;">
          Cet email a été envoyé automatiquement. Merci de ne pas y répondre.
        </p>
      </div>
    `,
  };
}

module.exports = { templateBienvenue, templateDemande, templateCodePin };

