// utils/emailTemplates.js

const ROUGE = '#9B111E';
const ROUGE_FONCE = '#6E0B14';
const ROSE = '#FBECEE';
const TEXTE = '#1A1213';
const GRIS = '#776668';
const BORDURE = '#EADCDC';
const FOND = '#FAF7F6';

// Protège le HTML contre les caractères spéciaux saisis par l'utilisateur
const esc = (valeur) =>
  String(valeur ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const nomComplet = (prenom, nom) => esc(prenom ? `${prenom} ${nom}` : nom);

// Bouton compatible avec tous les clients mail (Outlook compris)
const bouton = (lien, texte) => `
  <table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin: 28px auto 8px;">
    <tr>
      <td align="center" bgcolor="${ROUGE}" style="border-radius: 28px;">
        <a href="${lien}" style="display: inline-block; padding: 14px 34px; font-family: Arial, Helvetica, sans-serif;
           font-size: 15px; font-weight: bold; color: #FFFFFF; text-decoration: none; border-radius: 28px;">
          ${texte}
        </a>
      </td>
    </tr>
  </table>`;

// Gabarit commun : mêmes en-tête et pied de page pour tous les emails
function gabarit({ apercu, contenu }) {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <style>
    @media (prefers-color-scheme: dark) {
      .fond { background-color: #151011 !important; }
      .carte { background-color: #221A1B !important; border-color: #423033 !important; }
      .titre, .valeur { color: #F7F2F2 !important; }
      .texte, .legende { color: #C9BDBE !important; }
      .encadre { background-color: #33252A !important; border-color: #423033 !important; }
    }
    @media only screen and (max-width: 620px) {
      .carte { padding: 24px 18px !important; }
    }
  </style>
</head>
<body class="fond" style="margin: 0; padding: 0; background-color: ${FOND};">
  <div style="display: none; max-height: 0; overflow: hidden; opacity: 0; color: transparent;">${apercu}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="fond" bgcolor="${FOND}" style="background-color: ${FOND};">
    <tr>
      <td align="center" style="padding: 28px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px;">

          <!-- En-tête -->
          <tr>
            <td align="center" bgcolor="${ROUGE}" style="background-color: ${ROUGE}; border-radius: 24px 24px 0 0; padding: 30px 20px;">
              <div style="font-family: Arial, Helvetica, sans-serif; font-size: 26px; font-weight: bold; letter-spacing: 1px; color: #FFFFFF;">
                Shams Tour
              </div>
              <div style="font-family: Arial, Helvetica, sans-serif; font-size: 12px; letter-spacing: 2px; color: #F3C9CE; margin-top: 6px;">
                SÉJOURS SUR MESURE · MAJUNGA
              </div>
            </td>
          </tr>

          <!-- Contenu -->
          <tr>
            <td class="carte" bgcolor="#FFFFFF" style="background-color: #FFFFFF; padding: 34px 32px; border: 1px solid ${BORDURE}; border-top: none; border-radius: 0 0 24px 24px;
                font-family: Arial, Helvetica, sans-serif;">
              ${contenu}
            </td>
          </tr>

          <!-- Pied de page -->
          <tr>
            <td align="center" style="padding: 20px 10px; font-family: Arial, Helvetica, sans-serif; font-size: 12px; line-height: 18px; color: ${GRIS};">
              Cet email a été envoyé automatiquement. Merci de ne pas y répondre.<br>
              © Shams Tour · Madagascar
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

const salutation = (nomAffiche) => `
  <h2 class="titre" style="margin: 0 0 14px; font-size: 22px; color: ${TEXTE};">Bonjour ${nomAffiche},</h2>`;

const paragraphe = (html) => `
  <p class="texte" style="margin: 0 0 14px; font-size: 15px; line-height: 24px; color: ${GRIS};">${html}</p>`;

/**
 * Template : Email de bienvenue (création de compte)
 */
function templateBienvenue({ nom, prenom }) {
  const nomAffiche = nomComplet(prenom, nom);

  const avantage = (emoji, titre, detail) => `
    <tr>
      <td width="44" valign="top" style="padding: 8px 0;">
        <div style="width: 36px; height: 36px; line-height: 36px; text-align: center; border-radius: 18px; background-color: ${ROSE}; font-size: 17px;">${emoji}</div>
      </td>
      <td valign="top" style="padding: 8px 0 8px 10px;">
        <div class="valeur" style="font-size: 15px; font-weight: bold; color: ${TEXTE};">${titre}</div>
        <div class="legende" style="font-size: 13px; line-height: 19px; color: ${GRIS}; margin-top: 2px;">${detail}</div>
      </td>
    </tr>`;

  return {
    subject: 'Bienvenue chez Shams Tour ! 🎉',
    html: gabarit({
      apercu: 'Votre compte est créé : découvrez nos séjours à Madagascar.',
      contenu: `
        ${salutation(nomAffiche)}
        ${paragraphe('Votre compte a été créé avec succès ! 🎉 Nous sommes ravis de vous compter parmi nos voyageurs.')}
        ${paragraphe('Vous pouvez dès maintenant :')}
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin: 6px 0 4px;">
          ${avantage('🧭', 'Explorer', 'Nos circuits et activités à Madagascar')}
          ${avantage('✨', 'Créer', 'Vos séjours personnalisés')}
          ${avantage('📍', 'Suivre', "L'avancement de vos demandes")}
        </table>
        ${bouton('https://shams-tour.com', 'Découvrir Shams Tour')}`,
    }),
  };
}

/**
 * Template : Email de confirmation de demande
 */
function templateDemande({ nom, prenom, reference, destination, dateDepart, prixEstime, jetonSuivi }) {
  const nomAffiche = nomComplet(prenom, nom);
  const lienSuivi = `https://shams-tour.com/suivi/${encodeURIComponent(jetonSuivi ?? '')}`;

  const ligne = (label, valeur, dernier, couleur) => `
    <tr>
      <td class="legende" style="padding: 12px 0; font-size: 14px; color: ${GRIS};${dernier ? '' : ` border-bottom: 1px solid ${BORDURE};`}">${label}</td>
      <td class="valeur" align="right" style="padding: 12px 0; font-size: 14px; font-weight: bold; color: ${couleur || TEXTE};${dernier ? '' : ` border-bottom: 1px solid ${BORDURE};`}">${valeur}</td>
    </tr>`;

  return {
    subject: `Confirmation de votre demande ${reference} - Shams Tour`,
    html: gabarit({
      apercu: `Demande ${esc(reference)} bien reçue : un conseiller vous contactera.`,
      contenu: `
        ${salutation(nomAffiche)}
        ${paragraphe('Nous avons bien reçu votre demande de séjour. ✅')}
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="encadre" bgcolor="${ROSE}"
               style="background-color: ${ROSE}; border: 1px solid ${BORDURE}; border-radius: 18px; margin: 20px 0;">
          <tr>
            <td style="padding: 18px 22px;">
              <div class="titre" style="font-size: 12px; font-weight: bold; letter-spacing: 1.5px; color: ${ROUGE};">RÉCAPITULATIF</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top: 6px;">
                ${ligne('Référence', esc(reference))}
                ${ligne('Destination', esc(destination))}
                ${ligne('Date de départ', esc(dateDepart))}
                ${ligne('Prix estimé', `${Number(prixEstime).toLocaleString('fr-FR')} Ar`, true, ROUGE)}
              </table>
            </td>
          </tr>
        </table>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="encadre" bgcolor="#FFFFFF"
               style="border: 1px solid ${BORDURE}; border-left: 4px solid ${ROUGE}; border-radius: 12px;">
          <tr>
            <td class="texte" style="padding: 14px 18px; font-size: 14px; line-height: 22px; color: ${GRIS};">
              <strong style="color: ${ROUGE};">Important :</strong> votre demande n'est pas encore une réservation confirmée.
              Un conseiller vous contactera pour vérifier les disponibilités et confirmer votre voyage.
            </td>
          </tr>
        </table>
        ${bouton(lienSuivi, 'Suivre ma demande')}`,
    }),
  };
}

/**
 * Template : Code PIN de réinitialisation de mot de passe
 */
function templateCodePin({ nom, prenom, codePin }) {
  const nomAffiche = nomComplet(prenom, nom);

  return {
    subject: 'Code de réinitialisation - Shams Tour',
    html: gabarit({
      apercu: `Votre code de vérification : ${esc(codePin)} (valable 15 minutes).`,
      contenu: `
        ${salutation(nomAffiche)}
        ${paragraphe('Vous avez demandé à réinitialiser votre mot de passe. Voici votre code de vérification :')}
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="encadre" bgcolor="${ROSE}"
               style="background-color: ${ROSE}; border: 1px solid ${BORDURE}; border-radius: 20px; margin: 22px 0;">
          <tr>
            <td align="center" style="padding: 28px 16px;">
              <div class="legende" style="font-size: 13px; color: ${GRIS};">Votre code de vérification</div>
              <div style="margin: 14px 0 10px; font-family: 'Courier New', Courier, monospace; font-size: 44px; font-weight: bold; letter-spacing: 10px; color: ${ROUGE};">
                ${esc(codePin)}
              </div>
              <div class="legende" style="font-size: 12px; color: ${GRIS};">⏱ Valable 15 minutes</div>
            </td>
          </tr>
        </table>
        ${paragraphe("Saisissez ce code dans l'application pour choisir un nouveau mot de passe.")}
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="encadre" bgcolor="#FFFFFF"
               style="border: 1px solid ${BORDURE}; border-left: 4px solid ${ROUGE_FONCE}; border-radius: 12px; margin-top: 18px;">
          <tr>
            <td class="texte" style="padding: 14px 18px; font-size: 13px; line-height: 20px; color: ${GRIS};">
              <strong style="color: ${ROUGE};">Ce n'était pas vous ?</strong> Ignorez simplement cet email :
              votre mot de passe restera inchangé.
            </td>
          </tr>
        </table>`,
    }),
  };
}
/**
 * Template : Email de notification à l'admin (nouvelle demande)
 */
function templateAdminDemande({
  reference,
  nomClient,
  telephone,
  emailClient,
  destination,
  dateDepart,
  nombreJours,
  adultes,
  enfants,
  prixEstime,
  typeDemande,
  activites,
  lienAdmin,
}) {
  const activitesHtml = activites && activites.length > 0
    ? activites.map(act => `
        <tr>
          <td style="padding: 6px 0; border-bottom: 1px solid #eee; color: #555;">${act.nom}</td>
          <td style="padding: 6px 0; border-bottom: 1px solid #eee; text-align: right; font-weight: 600; color: #2C3E50;">
            ${Number(act.prix_vente).toLocaleString('fr-FR')} Ar
          </td>
        </tr>
      `).join('')
    : '<tr><td colspan="2" style="padding: 6px 0; color: #999; font-style: italic;">Aucune activité</td></tr>';

  return {
    subject: `🔔 Nouvelle demande ${reference} — ${nomClient}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px;">
        <div style="text-align: center; margin-bottom: 24px;">
          <h1 style="color: #C0392B; margin: 0;">Shams Tour</h1>
          <p style="color: #666; margin: 4px 0 0; font-size: 13px;">Nouvelle demande client</p>
        </div>

        <div style="background: #FFF3E0; border-left: 4px solid #E67E22; padding: 12px 16px; margin-bottom: 20px; border-radius: 8px;">
          <p style="margin: 0; font-size: 14px; color: #E67E22; font-weight: 700;">
            🔔 Une nouvelle demande vient d'être créée
          </p>
        </div>

        <h2 style="color: #2C3E50; font-size: 18px; margin-bottom: 12px;">
          Référence : ${reference}
        </h2>

        <div style="background: #F8F9FA; border-radius: 12px; padding: 20px; margin: 20px 0;">
          <h3 style="color: #2C3E50; margin-top: 0; font-size: 15px;">👤 Informations client</h3>
          <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
            <tr>
              <td style="padding: 6px 0; color: #666; width: 40%;">Nom</td>
              <td style="padding: 6px 0; font-weight: 700; color: #2C3E50;">${nomClient}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #666;">Téléphone</td>
              <td style="padding: 6px 0; font-weight: 700; color: #2C3E50;">
                <a href="tel:${telephone}" style="color: #C0392B; text-decoration: none;">${telephone}</a>
              </td>
            </tr>
            ${emailClient ? `
            <tr>
              <td style="padding: 6px 0; color: #666;">Email</td>
              <td style="padding: 6px 0; font-weight: 700; color: #2C3E50;">
                <a href="mailto:${emailClient}" style="color: #C0392B; text-decoration: none;">${emailClient}</a>
              </td>
            </tr>` : ''}
          </table>
        </div>

        <div style="background: #F8F9FA; border-radius: 12px; padding: 20px; margin: 20px 0;">
          <h3 style="color: #2C3E50; margin-top: 0; font-size: 15px;">🗺️ Détails du voyage</h3>
          <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
            <tr>
              <td style="padding: 6px 0; color: #666; width: 40%;">Type</td>
              <td style="padding: 6px 0; font-weight: 700; color: #2C3E50;">${typeDemande}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #666;">Destination</td>
              <td style="padding: 6px 0; font-weight: 700; color: #2C3E50;">${destination}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #666;">Date de départ</td>
              <td style="padding: 6px 0; font-weight: 700; color: #2C3E50;">${dateDepart}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #666;">Nombre de jours</td>
              <td style="padding: 6px 0; font-weight: 700; color: #2C3E50;">${nombreJours}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #666;">Voyageurs</td>
              <td style="padding: 6px 0; font-weight: 700; color: #2C3E50;">${adultes} adulte(s)${enfants > 0 ? ` + ${enfants} enfant(s)` : ''}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #666;">Prix estimé</td>
              <td style="padding: 6px 0; font-weight: 800; color: #C0392B; font-size: 16px;">
                ${Number(prixEstime).toLocaleString('fr-FR')} Ar
              </td>
            </tr>
          </table>
        </div>

        ${activites && activites.length > 0 ? `
        <div style="background: #F8F9FA; border-radius: 12px; padding: 20px; margin: 20px 0;">
          <h3 style="color: #2C3E50; margin-top: 0; font-size: 15px;">📋 Activités choisies (${activites.length})</h3>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
            ${activitesHtml}
          </table>
        </div>` : ''}

        <div style="text-align: center; margin: 30px 0;">
          <a href="${lienAdmin}" 
             style="display: inline-block; background: #C0392B; color: white; padding: 14px 32px; 
                    text-decoration: none; border-radius: 25px; font-weight: bold; font-size: 15px;">
            🔗 Voir la demande dans l'admin
          </a>
        </div>

        <p style="color: #999; font-size: 12px; text-align: center; margin-top: 30px;">
          Cet email a été envoyé automatiquement. Merci de ne pas y répondre.
        </p>
      </div>
    `,
  };
}

module.exports = { templateBienvenue, templateDemande, templateCodePin, templateAdminDemande };


