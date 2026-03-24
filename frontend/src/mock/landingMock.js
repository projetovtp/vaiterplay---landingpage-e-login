// Mock data for VaiTerPlay landing page

export const mockFormSubmit = (formData) => {
  // Simulate API call
  return new Promise((resolve) => {
    setTimeout(() => {
      // Save to localStorage for demo purposes
      const submissions = JSON.parse(localStorage.getItem('vtp_submissions') || '[]');
      const newSubmission = {
        id: Date.now(),
        ...formData,
        timestamp: new Date().toISOString()
      };
      submissions.push(newSubmission);
      localStorage.setItem('vtp_submissions', JSON.stringify(submissions));
      
      resolve({
        success: true,
        message: 'Formulário enviado com sucesso! Entraremos em contato em breve.',
        data: newSubmission
      });
    }, 1000);
  });
};

export const getSubmissions = () => {
  return JSON.parse(localStorage.getItem('vtp_submissions') || '[]');
};

// Mock FAQ data
export const faqData = [
  {
    id: 1,
    question: "Meu cliente precisa baixar aplicativo?",
    answer: "Não. O agendamento acontece pelo WhatsApp."
  },
  {
    id: 2,
    question: "Como funciona o pagamento?",
    answer: "O cliente pode pagar online no momento da reserva ou escolher pagar presencialmente na quadra. Você marca como 'pendente' e controla tudo pelo painel."
  },
  {
    id: 3,
    question: "Funciona com mais de uma quadra?",
    answer: "Sim. Você gerencia várias quadras com separação e visão clara da operação."
  },
  {
    id: 4,
    question: "Eu consigo controlar pagamentos?",
    answer: "Sim. Você acompanha status (pago/pendente) tanto de pagamentos online quanto presenciais, tudo em um único painel organizado."
  },
  {
    id: 5,
    question: "Isso substitui planilhas e caderno?",
    answer: "Sim. O VaiTerPlay centraliza agenda, clientes e operação em um único sistema."
  },
  {
    id: 6,
    question: "Como eu começo?",
    answer: "É só preencher o formulário ou chamar no WhatsApp para ver uma demonstração."
  }
];
