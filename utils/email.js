// utils/email.js
const axios = require('axios');

const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';

async function envoyerEmail({ to, subject, html }) {
  try {
    if (!process.env.BREVO_API_KEY) {
      console.error('❌ BREVO_API_KEY non définie');
      return { success: false, error: 'Configuration email manquante' };
    }

    if (!process.env.EMAIL_FROM) {
      console.error('❌ EMAIL_FROM non définie');
      return { success: false, error: 'Configuration email manquante' };
    }

    const response = await axios.post(
      BREVO_API_URL,
      {
        sender: {
          name: 'Shams Tour',
          email: process.env.EMAIL_FROM,
        },
        to: [{ email: to }],
        subject,
        htmlContent: html,
      },
      {
        headers: {
          'api-key': process.env.BREVO_API_KEY,
          'Content-Type': 'application/json',
        },
        timeout: 15000,
      }
    );

    console.log(` Email envoyé à ${to} (messageId: ${response.data.messageId})`);
    return { success: true, messageId: response.data.messageId };
  } catch (error) {
    console.error('❌ Erreur envoi email Brevo:', {
      status: error.response?.status,
      data: error.response?.data,
      message: error.message,
    });
    return {
      success: false,
      error: error.response?.data?.message || error.message,
    };
  }
}

module.exports = { envoyerEmail };
